import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { build } from 'vite';
import { describe, expect, it, vi } from 'vitest';
import { AdminErrorBoundary } from '../src/App';

const ROOT = resolve(__dirname, '..');

function parseHeaders(raw: string): Map<string, Map<string, string>> {
  const rules = new Map<string, Map<string, string>>();
  let current: Map<string, string> | null = null;
  for (const line of raw.split(/\r?\n/)) {
    if (!line.trim() || line.trimStart().startsWith('#')) continue;
    if (/^\s+/.test(line)) {
      if (!current) throw new Error(`Header line without path rule: ${line}`);
      const colon = line.indexOf(':');
      if (colon === -1) throw new Error(`Malformed header line: ${line}`);
      const name = line.slice(0, colon).trim().toLowerCase();
      const value = line.slice(colon + 1).trim();
      const prev = current.get(name);
      current.set(name, prev ? `${prev}, ${value}` : value);
    } else {
      const pattern = line.trim();
      current = rules.get(pattern) ?? new Map<string, string>();
      rules.set(pattern, current);
    }
  }
  return rules;
}

function parseCsp(policy: string): Map<string, string[]> {
  const directives = new Map<string, string[]>();
  for (const part of policy.split(';')) {
    const tokens = part.trim().split(/\s+/).filter(Boolean);
    if (tokens.length === 0) continue;
    const [name, ...sources] = tokens;
    directives.set(name!.toLowerCase(), sources);
  }
  return directives;
}

function sha256Source(text: string): string {
  return `'sha256-${createHash('sha256').update(text, 'utf8').digest('base64')}'`;
}

function isRelativeAsset(url: string): boolean {
  return !url.startsWith('//') && !/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(url);
}

function cspMatchesUrl(sources: string[], target: string): boolean {
  if (isRelativeAsset(target)) return sources.includes("'self'");
  const url = new URL(target);
  for (const src of sources) {
    if (src === '*' || src === `${url.protocol}`) return true;
    if (src.startsWith("'")) continue;
    if (src.includes('://*.')) {
      const [scheme, rest] = src.split('://*.');
      if (`${url.protocol}` === `${scheme}:` && (url.hostname === rest || url.hostname.endsWith(`.${rest}`))) return true;
      continue;
    }
    if (src.includes('://')) {
      const parsed = new URL(src);
      if (parsed.origin !== url.origin) continue;
      if (parsed.pathname === '/' && !src.endsWith('/')) return true;
      if (src.endsWith('/') ? url.pathname.startsWith(parsed.pathname) : url.pathname === parsed.pathname) return true;
    }
  }
  return false;
}

function attr(tag: string, name: string): string | null {
  const match = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag);
  return match ? (match[1] ?? match[2] ?? match[3] ?? null) : null;
}

function metaContent(html: string, keyAttr: 'property' | 'name', keyValue: string): string | null {
  for (const match of html.matchAll(/<meta\b([^>]*)>/gi)) {
    const attrs = match[1] ?? '';
    if (attr(attrs, keyAttr) === keyValue) return attr(attrs, 'content');
  }
  return null;
}

function checkHtmlDocument(filePath: string, csp: Map<string, string[]>): void {
  const html = readFileSync(filePath, 'utf8');
  const scriptSrc = csp.get('script-src') ?? csp.get('default-src') ?? [];
  const styleSrc = csp.get('style-src') ?? csp.get('default-src') ?? [];
  const imgSrc = csp.get('img-src') ?? csp.get('default-src') ?? [];
  const manifestSrc = csp.get('manifest-src') ?? csp.get('default-src') ?? [];

  for (const match of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    const src = attr(match[1] ?? '', 'src');
    if (src) {
      expect(cspMatchesUrl(scriptSrc, src), `${filePath}: script src "${src}"`).toBe(true);
    } else {
      const body = match[2] ?? '';
      expect(scriptSrc, `${filePath}: inline script requires matching sha256 hash`).toContain(sha256Source(body));
    }
  }

  for (const match of html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)) {
    const body = match[1] ?? '';
    const allowed = styleSrc.includes("'unsafe-inline'") || styleSrc.includes(sha256Source(body));
    expect(allowed, `${filePath}: inline <style> not covered by style-src`).toBe(true);
  }

  for (const match of html.matchAll(/<link\b([^>]*)>/gi)) {
    const attrs = match[1] ?? '';
    const rel = (attr(attrs, 'rel') ?? '').toLowerCase().split(/\s+/);
    const href = attr(attrs, 'href');
    if (!href) continue;
    if (rel.includes('stylesheet')) expect(cspMatchesUrl(styleSrc, href), `${filePath}: stylesheet "${href}"`).toBe(true);
    if (rel.includes('icon') || rel.includes('apple-touch-icon')) expect(cspMatchesUrl(imgSrc, href), `${filePath}: icon "${href}"`).toBe(true);
    if (rel.includes('manifest')) expect(cspMatchesUrl(manifestSrc, href), `${filePath}: manifest "${href}"`).toBe(true);
  }

  for (const match of html.matchAll(/<img\b([^>]*)>/gi)) {
    const src = attr(match[1] ?? '', 'src');
    if (src) expect(cspMatchesUrl(imgSrc, src), `${filePath}: img "${src}"`).toBe(true);
  }
}

function walkFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkFiles(full));
    else out.push(full);
  }
  return out;
}

describe('public/_headers security policy', () => {
  const rawHeaders = readFileSync(join(ROOT, 'public/_headers'), 'utf8');
  const rules = parseHeaders(rawHeaders);
  const globalHeaders = rules.get('/*')!;
  const csp = parseCsp(globalHeaders?.get('content-security-policy') ?? '');

  it('sets required security headers on /* without breaking Google popup auth', () => {
    expect(globalHeaders).toBeDefined();
    expect(globalHeaders.get('x-content-type-options')).toBe('nosniff');
    expect(globalHeaders.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
    expect(globalHeaders.get('x-frame-options')).toBe('DENY');
    expect(globalHeaders.get('strict-transport-security')).toBe('max-age=31536000');
    expect(globalHeaders.has('cross-origin-opener-policy')).toBe(false);
  });

  it('keeps platform revalidation default with no long Cache-Control and preserves Pages fallback', () => {
    for (const [pattern, ruleHeaders] of rules) {
      const cacheControl = ruleHeaders.get('cache-control');
      expect(cacheControl, `${pattern} must not set Cache-Control`).toBeUndefined();
    }
    expect(existsSync(join(ROOT, 'public/404.html'))).toBe(false);
  });

  it('enforces strict script-src, frame-ancestors, and required Google / API origins', () => {
    const scriptSrc = csp.get('script-src') ?? [];
    expect(scriptSrc).toContain("'self'");
    expect(scriptSrc).not.toContain("'unsafe-inline'");
    expect(scriptSrc).not.toContain("'unsafe-eval'");
    expect(scriptSrc).toContain('https://accounts.google.com/gsi/client');
    expect(scriptSrc.join(' ')).not.toContain('connect.facebook.net');

    expect(csp.get('default-src')).toEqual(["'self'"]);
    expect(csp.get('object-src')).toEqual(["'none'"]);
    expect(csp.get('base-uri')).toEqual(["'self'"]);
    expect(csp.get('form-action')).toEqual(["'self'"]);
    expect(csp.get('frame-ancestors')).toEqual(["'none'"]);

    expect(csp.get('style-src')).toContain("'self'");
    expect(csp.get('style-src')).toContain('https://accounts.google.com/gsi/style');
    expect(csp.get('frame-src')).toContain('https://accounts.google.com/gsi/');
    expect(csp.get('img-src')).toContain("'self'");
    expect(csp.get('img-src')).toContain('https://*.googleusercontent.com');

    const connectSrc = csp.get('connect-src') ?? [];
    expect(connectSrc).toContain("'self'");
    expect(connectSrc).toContain('https://accounts.google.com/gsi/');
    expect(connectSrc).toContain('https://api.maciokyu.com');
    expect(connectSrc).toContain('wss://api.maciokyu.com');

    const workflow = readFileSync(join(ROOT, '.github/workflows/cloudflare.yml'), 'utf8');
    const mpMatch = /VITE_MP_SERVER:\s*(https:\/\/\S+)/.exec(workflow);
    expect(mpMatch?.[1]).toBeDefined();
    const apiOrigin = new URL(mpMatch![1]!).origin;
    expect(cspMatchesUrl(connectSrc, apiOrigin)).toBe(true);
    expect(cspMatchesUrl(connectSrc, apiOrigin.replace(/^https:/, 'wss:'))).toBe(true);
  });

  it('covers index.html and every page under public/legal/', () => {
    checkHtmlDocument(join(ROOT, 'index.html'), csp);
    const legalDir = join(ROOT, 'public/legal');
    const legalPages = readdirSync(legalDir).filter(name => name.endsWith('.html'));
    expect(legalPages.length).toBeGreaterThan(0);
    for (const page of legalPages) {
      checkHtmlDocument(join(legalDir, page), csp);
    }
  });

  it('defines Open Graph / Twitter preview tags, an under-300KB og:image, and static Memuat fallback', () => {
    const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
    expect(metaContent(html, 'property', 'og:type')).toBe('website');
    expect(metaContent(html, 'property', 'og:site_name')).toBe('maciokYU!');
    expect(metaContent(html, 'property', 'og:title')).toBeTruthy();
    expect(metaContent(html, 'property', 'og:description')).toBeTruthy();
    expect(metaContent(html, 'property', 'og:url')).toBe('https://maciokyu.com/');
    expect(metaContent(html, 'property', 'og:image:width')).toBe('1200');
    expect(metaContent(html, 'property', 'og:image:height')).toBe('630');
    expect(metaContent(html, 'property', 'og:image:alt')).toBeTruthy();
    expect(metaContent(html, 'name', 'twitter:card')).toBe('summary_large_image');

    const ogImage = metaContent(html, 'property', 'og:image');
    expect(ogImage).toMatch(/^https:\/\/maciokyu\.com\//);
    const imageFile = join(ROOT, 'public', new URL(ogImage!).pathname.slice(1));
    expect(existsSync(imageFile)).toBe(true);
    expect(statSync(imageFile).size).toBeLessThan(300 * 1024);

    expect(html).toContain('<div id="root"><p class="boot-loading" role="status">Memuat…</p></div>');
    expect(html).not.toMatch(/style\s*=/i);
  });

  it('covers or explicitly accounts for every external origin referenced in src/', () => {
    const scriptSrc = csp.get('script-src') ?? [];
    const connectSrc = csp.get('connect-src') ?? [];
    const frameSrc = csp.get('frame-src') ?? [];
    const imgSrc = csp.get('img-src') ?? [];

    // Navigation-only targets (window.open / location.replace / share text), dev fixtures, and switched-off features.
    const nonCspFetchOrigins = new Map<string, 'navigation' | 'disabled-facebook' | 'dev-only'>([
      ['https://wa.me', 'navigation'],
      ['https://maciokyu.com', 'navigation'],
      ['https://connect.facebook.net', 'disabled-facebook'],
      ['http://localhost', 'dev-only'],
    ]);

    for (const file of walkFiles(join(ROOT, 'src'))) {
      const text = readFileSync(file, 'utf8');
      for (const match of text.matchAll(/(?:https?|wss?):\/\/[^\s'"`<>)]+/g)) {
        const rawUrl = match[0];
        const cleanUrl = rawUrl.replace(/\$\{.*$/, '');
        const origin = new URL(cleanUrl).origin;
        const category = nonCspFetchOrigins.get(origin);
        if (category === 'disabled-facebook') {
          expect(readFileSync(join(ROOT, 'src/net/config.ts'), 'utf8')).toContain('facebookEnabled: false');
          expect(cspMatchesUrl(scriptSrc, cleanUrl)).toBe(false);
          continue;
        }
        if (category === 'navigation' || category === 'dev-only') continue;

        const covered =
          cspMatchesUrl(scriptSrc, cleanUrl) ||
          cspMatchesUrl(connectSrc, cleanUrl) ||
          cspMatchesUrl(frameSrc, cleanUrl) ||
          cspMatchesUrl(imgSrc, cleanUrl);
        expect(covered, `Uncovered external URL "${cleanUrl}" in ${file}`).toBe(true);
      }
    }
  });

  it('scans built JS and CSS output for inlined data: assets incompatible with CSP and verifies logo/AdminPage splitting', async () => {
    const imgSrc = csp.get('img-src') ?? [];
    const styleSrc = csp.get('style-src') ?? [];
    const result = await build({
      configFile: join(ROOT, 'vite.config.ts'),
      logLevel: 'silent',
      build: { write: false, sourcemap: false },
    });
    const outputs = (Array.isArray(result) ? result : [result]).flatMap(r => ('output' in r ? r.output : []));
    const assetNames = outputs.map(o => o.fileName);
    expect(assetNames.some(name => /^assets\/maciokyu-logo-[^/]+\.webp$/.test(name))).toBe(true);
    expect(assetNames.some(name => /^assets\/maciokyu-logo-sm-[^/]+\.webp$/.test(name))).toBe(true);
    expect(assetNames.some(name => /^assets\/AdminPage-[^/]+\.js$/.test(name))).toBe(true);

    for (const entry of outputs) {
      const isCss = entry.type === 'asset' && entry.fileName.endsWith('.css');
      const isJs = entry.type === 'chunk';
      if (!isCss && !isJs) continue;
      const source = isJs ? entry.code : typeof entry.source === 'string' ? entry.source : Buffer.from(entry.source).toString('utf8');
      for (const match of source.matchAll(/["'(](data:([a-z0-9.+-]+\/[a-z0-9.+-]+)[;,])/gi)) {
        const mime = (match[2] ?? '').toLowerCase();
        const directive = mime.startsWith('image/') ? imgSrc : styleSrc;
        expect(directive, `Built ${entry.fileName} contains ${match[1]} without CSP data: allowance`).toContain('data:');
      }
    }
  }, 20000);

  it('opens WhatsApp invite links with noopener,noreferrer in RoomLobby', () => {
    const lobby = readFileSync(join(ROOT, 'src/ui/components/RoomLobby.tsx'), 'utf8');
    expect(lobby).toContain("window.open(whatsAppUrl(text), '_blank', 'noopener,noreferrer')");
  });

  it('renders an Indonesian error card with Muat ulang when lazy AdminPage fails', () => {
    expect(AdminErrorBoundary.getDerivedStateFromError()).toEqual({ failed: true });

    const ok = renderToStaticMarkup(createElement(AdminErrorBoundary, null, createElement('p', null, 'ok')));
    expect(ok).toBe('<p>ok</p>');

    const onReload = vi.fn();
    const boundary = new AdminErrorBoundary({ children: null, onReload });
    boundary.state = { failed: true };
    const fallbackEl = boundary.render();
    const html = renderToStaticMarkup(fallbackEl);
    expect(html).toContain('class="menu-card admin-settings"');
    expect(html).toContain('role="alert"');
    expect(html).toContain('Halaman admin gagal dimuat.');
    expect(html).toContain('Muat ulang');

    const findButton = (node: unknown): { props: { onClick?: () => void } } | null => {
      if (!node || typeof node !== 'object') return null;
      const el = node as { type?: unknown; props?: { children?: unknown; onClick?: () => void } };
      if (el.type === 'button') return el as { props: { onClick?: () => void } };
      const children = el.props?.children;
      for (const child of Array.isArray(children) ? children : [children]) {
        const hit = findButton(child);
        if (hit) return hit;
      }
      return null;
    };
    findButton(fallbackEl)?.props.onClick?.();
    expect(onReload).toHaveBeenCalledOnce();
  });
});
