import { afterEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { build } from 'vite';
import { resolve } from 'node:path';
import { version } from '../../package.json';
import { versionPlugin } from '../../vite.config';
import { createUpdateChecker, isNewerVersion, startUpdateChecks, UPDATE_DISMISSED_KEY } from '../../src/ui/update-check';
import { UpdateBanner, UpdateNotice } from '../../src/ui/components/UpdateBanner';

afterEach(() => vi.useRealTimers());

describe('numeric release versions', () => {
  it.each([
    ['1.8.16', '1.8.9', true], ['1.8.16', '1.9.0', false], ['1.9.0', '1.8.16', true],
    ['2.0.0', '1.8.16', true], ['1.8.16', '1.8.16', false], ['1.8.9', '1.8.16', false],
    ['garbage', '1.8.16', false], ['1.9', '1.8.16', false], ['1.9.0oops', '1.8.16', false],
    ['1.9.0', 'garbage', false], [null, '1.8.16', false], ['01.9.0', '1.8.16', false],
  ])('%s compared with %s is newer: %s', (next, current, expected) => {
    expect(isNewerVersion(next, current)).toBe(expected);
  });
});

function setup(initialDismissal: string | null = null) {
  let time = 0;
  const values = new Map<string, string>();
  if (initialDismissal) values.set(UPDATE_DISMISSED_KEY, initialDismissal);
  const storage = { getItem: vi.fn((key: string) => values.get(key) ?? null), setItem: vi.fn((key: string, value: string) => { values.set(key, value); }) };
  const request = vi.fn<typeof fetch>();
  const onUpdate = vi.fn();
  const checker = createUpdateChecker({ baseURI: 'https://example.com/game/?room=abc', currentVersion: '1.8.16', fetch: request, now: () => time, storage, onUpdate });
  const reply = (value: unknown, status = 200) => request.mockResolvedValueOnce(new Response(JSON.stringify(value), { status }));
  return { checker, request, reply, onUpdate, storage, advance: () => { time += 60_000; } };
}

describe('update checker', () => {
  it('only reports newer releases and uses a relative, uncached URL', async () => {
    const s = setup();
    for (const candidate of ['1.8.16', '1.8.9', 'garbage', '1.9.0']) {
      s.reply({ version: candidate });
      await s.checker.check();
      s.advance();
    }
    expect(s.onUpdate.mock.calls).toEqual([['1.9.0']]);
    expect(String(s.request.mock.calls[0]![0])).toBe('https://example.com/game/version.json?t=0');
    expect(s.request.mock.calls[0]![1]).toEqual({ cache: 'no-store' });
  });

  it('ignores network failures, non-200 responses, invalid JSON and invalid shapes, then retries', async () => {
    const s = setup();
    s.request.mockRejectedValueOnce(new Error('offline'));
    s.reply({ version: '1.9.0' }, 500);
    s.request.mockResolvedValueOnce(new Response('<html>fallback</html>'));
    for (const value of [null, {}, [], { version: 123 }]) s.reply(value);
    for (let i = 0; i < 7; i++) { await s.checker.check(); s.advance(); }
    expect(s.onUpdate).not.toHaveBeenCalled();
    s.reply({ version: '1.9.0' });
    await s.checker.check();
    expect(s.onUpdate).toHaveBeenCalledWith('1.9.0');
  });

  it('throttles failed as well as successful attempts to once a minute', async () => {
    const s = setup();
    s.request.mockRejectedValue(new Error('offline'));
    await s.checker.check();
    await s.checker.check();
    expect(s.request).toHaveBeenCalledTimes(1);
    s.advance();
    await s.checker.check();
    expect(s.request).toHaveBeenCalledTimes(2);
  });

  it('keeps at most one request in flight, even after a minute', async () => {
    const s = setup();
    let finish!: (response: Response) => void;
    s.request.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const pending = s.checker.check();
    s.advance();
    await s.checker.check();
    expect(s.request).toHaveBeenCalledTimes(1);
    finish(new Response('{"version":"1.9.0"}'));
    await pending;
    expect(s.onUpdate).toHaveBeenCalledWith('1.9.0');
  });

  it('honours persisted dismissal for only that version, and persists a new dismissal', async () => {
    const s = setup('1.9.0');
    s.reply({ version: '1.9.0' });
    await s.checker.check();
    expect(s.onUpdate).not.toHaveBeenCalled();
    s.advance(); s.reply({ version: '1.9.1' });
    await s.checker.check();
    expect(s.onUpdate).toHaveBeenLastCalledWith('1.9.1');
    s.checker.dismiss('1.9.1');
    expect(s.storage.setItem).toHaveBeenCalledWith(UPDATE_DISMISSED_KEY, '1.9.1');
    expect(s.onUpdate).toHaveBeenLastCalledWith(null);
    s.advance(); s.reply({ version: '1.9.1' });
    await s.checker.check();
    expect(s.onUpdate).toHaveBeenCalledTimes(2);
    s.advance(); s.reply({ version: '1.10.0' });
    await s.checker.check();
    expect(s.onUpdate).toHaveBeenLastCalledWith('1.10.0');
  });

  it('continues working when storage throws', async () => {
    const onUpdate = vi.fn();
    const checker = createUpdateChecker({ baseURI: 'https://example.com/', currentVersion: '1.8.16', onUpdate,
      fetch: vi.fn().mockResolvedValue(new Response('{"version":"1.9.0"}')),
      storage: { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } } });
    await checker.check();
    checker.dismiss('1.9.0');
    expect(onUpdate.mock.calls).toEqual([['1.9.0'], [null]]);
  });

  it('does not report a response after disposal', async () => {
    const s = setup();
    s.reply({ version: '1.9.0' });
    const pending = s.checker.check();
    s.checker.dispose();
    await pending;
    s.advance(); await s.checker.check();
    expect(s.onUpdate).not.toHaveBeenCalled();
    expect(s.request).toHaveBeenCalledTimes(1);
  });

  it('never replaces a newer detected release with an older deployment', async () => {
    const s = setup();
    s.reply({ version: '1.10.0' }); await s.checker.check();
    s.advance(); s.reply({ version: '1.9.0' }); await s.checker.check();
    expect(s.onUpdate.mock.calls).toEqual([['1.10.0']]);
  });

  it('checks after 30 seconds, every five minutes, on visibility and online, and cleans up', async () => {
    vi.useFakeTimers();
    const page = Object.assign(new EventTarget(), { visibilityState: 'hidden' });
    const target = Object.assign(new EventTarget(), { setTimeout, setInterval, clearTimeout, clearInterval });
    const s = setup();
    s.request.mockResolvedValue(new Response('{"version":"1.8.16"}'));
    const stop = startUpdateChecks(s.checker, page as unknown as Document, target as unknown as Window);
    await vi.advanceTimersByTimeAsync(29_999);
    expect(s.request).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(s.request).toHaveBeenCalledTimes(1);
    s.advance();
    await vi.advanceTimersByTimeAsync(300_000);
    expect(s.request).toHaveBeenCalledTimes(2);
    s.advance(); page.dispatchEvent(new Event('visibilitychange'));
    expect(s.request).toHaveBeenCalledTimes(2);
    page.visibilityState = 'visible'; page.dispatchEvent(new Event('visibilitychange'));
    await Promise.resolve(); await Promise.resolve();
    expect(s.request).toHaveBeenCalledTimes(3);
    // Flush the resolved request before the next event.
    await vi.advanceTimersByTimeAsync(0);
    s.advance(); target.dispatchEvent(new Event('online'));
    await vi.advanceTimersByTimeAsync(0);
    expect(s.request).toHaveBeenCalledTimes(4);
    stop(); s.advance();
    target.dispatchEvent(new Event('online'));
    page.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(600_000);
    expect(s.request).toHaveBeenCalledTimes(4);
    expect(vi.getTimerCount()).toBe(0);
  });
});

it('emits version.json with the package version during a Vite build', async () => {
  const result = await build({ configFile: false, logLevel: 'silent', plugins: [versionPlugin()], build: {
    write: false, rollupOptions: { input: resolve('src/ui/release.ts') },
  } });
  const outputs = Array.isArray(result) ? result : [result];
  const asset = outputs.flatMap(output => 'output' in output ? output.output : []).find(output => output.fileName === 'version.json');
  expect(asset?.type).toBe('asset');
  expect(asset && 'source' in asset ? JSON.parse(String(asset.source)) : null).toEqual({ version });
});

it('renders the banner copy and accessible buttons without a blocking dialog', () => {
  const html = renderToStaticMarkup(createElement(UpdateBanner, { onReload: vi.fn(), onClose: vi.fn() }));
  expect(html).toContain('Versi baru maciokYU! udah ada.');
  expect(html).toContain('Kursi kamu di room tetap aman.');
  expect(html).toContain('Muat ulang</button>');
  expect(html).toContain('aria-label="Tutup"');
  expect(html).toContain('role="status"');
  expect(html).not.toContain('role="dialog"');
  expect(renderToStaticMarkup(createElement(UpdateNotice))).toBe('');
});
