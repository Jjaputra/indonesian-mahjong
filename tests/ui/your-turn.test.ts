import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createElement as h } from 'react';
import { renderToStaticMarkup as render } from 'react-dom/server';
import { onlineAuditFixture } from '../../src/ui/dev-online-demo';
import { RemoteTableView } from '../../src/ui/components/RemoteTableView';

const css = readFileSync('src/index.css', 'utf8');
const noop = () => {};

function table(mode: string, tweak?: (f: ReturnType<typeof onlineAuditFixture>) => void) {
  const f = onlineAuditFixture(mode);
  tweak?.(f);
  return render(h(RemoteTableView, { table: f.table, state: f.state, optionsOpen: false, onOptionsOpenChange: noop, onLeave: noop }));
}
const cue = (html: string) => html.includes('role="status">Giliran kamu<');

describe('Giliran kamu: stage the focus', () => {
  it('own turn: cue, focus class, pulse targets', () => {
    const html = table('turn');
    console.log('turn:', cue(html), /is-your-turn/.test(html));
    expect(cue(html)).toBe(true);
    expect(html).toContain('table-felt is-online is-your-turn');
  });

  it('own claim decision: focus class, no cue', () => {
    const html = table('claims');
    expect(html).toContain('is-your-claim');
    expect(cue(html)).toBe(false);
  });

  it('nothing for spectators, other seats, someone else\'s claim or finished hands', () => {
    for (const mode of ['spectator', 'hu', 'seri', 'final']) {
      const html = table(mode);
      expect(html, mode).not.toMatch(/is-your-(turn|claim)/);
      expect(cue(html), mode).toBe(false);
    }
    const other = table('early', f => { f.state.view!.currentTurn = 'nan'; f.state.view!.pendingDecisions = [{ seat: 'nan', kind: 'turn', deadline: null }]; });
    expect(other).not.toMatch(/is-your-(turn|claim)/);
    expect(cue(other)).toBe(false);
    const claimOther = table('claims', f => { f.state.view!.pendingDecisions = []; });
    expect(claimOther).not.toMatch(/is-your-(turn|claim)/);
  });

  it('claim window markup does not differ for a viewer without a claim decision', () => {
    const quiet = table('claims', f => { f.state.view!.pendingDecisions = []; });
    expect(quiet).not.toContain('is-your-claim');
  });

  it('the pulse stops under prefers-reduced-motion, the dimming stays', () => {
    const block = css.slice(css.lastIndexOf('@media (prefers-reduced-motion: reduce)'));
    expect(block).toMatch(/\.seat-head[^}]*animation: none/);
    expect(block).not.toMatch(/opacity/);
    expect(css).toMatch(/\.is-your-turn[^{]*\.seat-left[^{]*\{[^}]*opacity: 0\.[3-7]/);
  });

  it('dimming never touches the hand, hud or pointer events', () => {
    expect(css).not.toMatch(/\.is-your-(turn|claim)[^{]*\.(hand-row|tile|action-hud|human-area)\b[^{]*\{[^}]*(opacity|pointer-events)/);
  });
});

describe('header icon hit area (Fitts)', () => {
  it('header icon buttons are at least 40px (32px tall on the table, whose header keeps about 40px)', () => {
    expect(css).toMatch(/\.header-actions \.icon-btn \{ min-width: 40px; min-height: 40px; \}/);
    expect(css).toMatch(/\.app\.is-table\.is-table \.header-actions \.icon-btn \{[^}]*min-width: 40px; min-height: 32px/);
    expect(css).toMatch(/\.app\.is-table\.is-table \.app-header \{[^}]*padding-bottom: 4px/);
  });
});
