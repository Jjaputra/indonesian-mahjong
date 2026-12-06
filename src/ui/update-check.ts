import { releaseVersion } from './release';

export const UPDATE_DISMISSED_KEY = 'maciokyu.update-dismissed.v1';
const MIN_CHECK_INTERVAL = 60_000;

/** Compare the numeric major/minor/patch of stable releases; invalid versions never win. */
export function isNewerVersion(candidate: unknown, current: string): candidate is string {
  const parse = (value: unknown) => typeof value === 'string' && /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(value)
    ? value.split('.').map(Number) : null;
  const next = parse(candidate);
  const previous = parse(current);
  if (!next || !previous || !next.every(Number.isSafeInteger) || !previous.every(Number.isSafeInteger)) return false;
  for (let i = 0; i < 3; i++) {
    if (next[i] !== previous[i]) return next[i]! > previous[i]!;
  }
  return false;
}

interface UpdateCheckOptions {
  baseURI: string;
  onUpdate: (version: string | null) => void;
  currentVersion?: string;
  fetch?: typeof fetch;
  now?: () => number;
  storage?: Pick<Storage, 'getItem' | 'setItem'>;
}

export function createUpdateChecker(options: UpdateCheckOptions) {
  const now = options.now ?? Date.now;
  const request = options.fetch ?? globalThis.fetch;
  let lastCheck = -Infinity;
  let inFlight = false;
  let disposed = false;
  let dismissed: string | null = null;
  let latest: string | null = null;
  try { dismissed = options.storage?.getItem(UPDATE_DISMISSED_KEY) ?? null; } catch { /* Storage may be unavailable. */ }

  return {
    async check() {
      const timestamp = now();
      if (disposed || inFlight || timestamp - lastCheck < MIN_CHECK_INTERVAL) return;
      lastCheck = timestamp;
      inFlight = true;
      try {
        const url = new URL('version.json', options.baseURI);
        url.searchParams.set('t', String(timestamp));
        const response = await request(url, { cache: 'no-store' });
        if (response.status !== 200) return;
        const data: unknown = await response.json();
        const version = data && typeof data === 'object' && 'version' in data ? data.version : null;
        if (!disposed && isNewerVersion(version, options.currentVersion ?? releaseVersion)
          && (!latest || isNewerVersion(version, latest))) {
          latest = version;
          if (version !== dismissed) options.onUpdate(version);
        }
      } catch { /* Retry quietly on the next tick. */ }
      finally { inFlight = false; }
    },
    dismiss(version: string) {
      dismissed = version;
      try { options.storage?.setItem(UPDATE_DISMISSED_KEY, version); } catch { /* Keep the live dismissal. */ }
      options.onUpdate(null);
    },
    dispose() { disposed = true; },
  };
}

export function startUpdateChecks(checker: ReturnType<typeof createUpdateChecker>, page: Document = document, target: Window = window) {
  const check = () => { void checker.check(); };
  const visible = () => { if (page.visibilityState === 'visible') check(); };
  let interval: number | undefined;
  const first = target.setTimeout(() => {
    check();
    interval = target.setInterval(check, 5 * 60_000);
  }, 30_000);
  page.addEventListener('visibilitychange', visible);
  target.addEventListener('online', check);
  return () => {
    target.clearTimeout(first);
    if (interval !== undefined) target.clearInterval(interval);
    page.removeEventListener('visibilitychange', visible);
    target.removeEventListener('online', check);
    checker.dispose();
  };
}
