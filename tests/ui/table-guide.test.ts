import { createElement as h } from 'react';
import { renderToStaticMarkup as render } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { onlineAuditFixture } from '../../src/ui/dev-online-demo';
import { PATTERNS } from '../../src/scoring';
import { helpDecisionKey, RemoteTableView } from '../../src/ui/components/RemoteTableView';
import { afterAction, enableHints, hintLine, newHints, recordAction, subscribeHints } from '../../src/ui/table-hints';
import { MatchScoreboard } from '../../src/ui/components/MatchBoard';
import { createMatch } from '../../src/ui/match';
import { TayLabel } from '../../src/ui/components/TayLabel';

const discard = { canDiscard: true, canSelfDrawHu: false, canPaoChin: false, ankongOptions: [], kakanOptions: [] };
const noop = () => {};
function table(demo: string) {
  return render(h(RemoteTableView, { ...onlineAuditFixture(demo), demo, optionsOpen: false, onOptionsOpenChange: noop, onLeave: noop }));
}

it('retires turn and claim hints independently after three decisions', () => {
  let hints = newHints;
  for (let i = 0; i < 3; i++) hints = afterAction(hints, 'discard');
  expect(hintLine(hints, 'turn', discard, false)).toBeNull();
  expect(hintLine(hints, 'claim', discard, false)).toBe('Klaim atau Lew');
  expect(hintLine({ ...hints, enabled: false }, 'claim', discard, false)).toBeNull();
  expect(hintLine(newHints, 'turn', discard, true)).toBe('Ketuk Buang');
});

it('prioritizes legal Hu, Pao Chin and both Kong options before discarding', () => {
  const kong = { ...discard, ankongOptions: [[]] };
  const pao = { ...kong, canPaoChin: true };
  expect(hintLine(newHints, 'turn', { ...pao, canSelfDrawHu: true }, true)).toBe('Ketuk Hu untuk menang');
  expect(hintLine(newHints, 'turn', pao, true)).toBe('Pao Chin atau Buang');
  expect(hintLine(newHints, 'turn', kong, false)).toBe('Kong atau Buang');
  const tile = onlineAuditFixture('turn').state.view!.hand[0]!;
  expect(hintLine(newHints, 'turn', { ...discard, kakanOptions: [{ tile, meldIndex: 0 }] }, true)).toBe('Kong atau Buang');
  expect(hintLine(newHints, 'turn', { ...discard, canDiscard: false }, false)).toBeNull();
  for (const action of ['ankong', 'kakan', 'selfHu', 'paoChin', 'claim', 'pass'] as const) {
    expect(afterAction(newHints, action).turn).toBe(0);
  }
});

it('shows hints only for own decisions and names the pending discard once', () => {
  expect(table('hint')).toContain('Pilih tile → Buang');
  expect(table('spectator')).not.toContain('Matikan petunjuk');
  const claim = table('claims');
  expect(claim).toContain('Ketuk Hu untuk menang');
  expect(table('pung')).toContain('Klaim atau Lew');
  expect(claim).toContain('pending-discard');
  expect(claim).not.toContain('claim-banner');
});

it('drops the hint once three sets need its width', () => {
  const show = (mode: string) => render(h(RemoteTableView, { demo: 'hint', ...onlineAuditFixture(mode), optionsOpen: false, onOptionsOpenChange: () => {}, onLeave: () => {} }));
  expect(show('melds-2')).toContain('hint-slot');
  expect(show('melds-4')).not.toContain('hint-slot');
  expect(show('melds-4')).toContain('aria-label="Cara main"');
});

it('keeps help mounted through other players’ moves and closes on a new local decision or hand end', () => {
  const waiting = helpDecisionKey(null, false, 100);
  expect(helpDecisionKey(null, false, 200, 'other')).toBe(waiting);
  expect(helpDecisionKey(null, true, null)).not.toBe(waiting);
  for (const kind of ['turn', 'claim'] as const) {
    const own = helpDecisionKey(kind, false, 300, 'a');
    expect(own).not.toBe(waiting);
    expect(helpDecisionKey(kind, false, 300, 'a')).toBe(own);
    expect(helpDecisionKey(kind, false, 400, 'a')).not.toBe(own);
    expect(helpDecisionKey(kind, true, 300, 'a')).not.toBe(own);
    expect(helpDecisionKey(kind, false, null, 'b')).not.toBe(helpDecisionKey(kind, false, null, 'a'));
  }
  expect(helpDecisionKey('claim', false, null)).not.toBe(helpDecisionKey('turn', false, null));
});

it('shows room information and only live scoring rows', () => {
  const html = table('help');
  expect(html).toContain('Kim sekarang');
  expect(html).toContain('minimal');
  expect(html).toContain('Tile ditarik otomatis');
  expect(html).toContain('Waktu tetap jalan');
  expect(html).toContain('Tile KIM (per tile)');
  expect(html).toContain('<th scope="col">Pola');
  expect(html).not.toContain('14 tile');
  expect(html.split('Daftar Tay</caption>')[1]!.match(/scope="row"/g)).toHaveLength(43);
  expect(html).not.toContain('Chicken Hand');
  expect(html).not.toMatch(/Hu langsung|langsung Hu/i);
});

it('gives every visible receipt pattern an expandable meaning', () => {
  for (const { id, name } of PATTERNS.values()) {
    if (id === 13) continue;
    const html = render(h(TayLabel, { id, name, initial: true }));
    expect(html, name).toContain('aria-expanded="true"');
    expect(html, name).toMatch(/<small>[^<]+<\/small>/);
  }
});

it('supports unknown legacy labels and the audit receipt', () => {
  expect(render(h(TayLabel, { id: 31, name: 'Ji Pa Ciok', initial: true }))).toContain('Sepasang tile');
  expect(render(h(TayLabel, { name: 'Legacy' }))).toBe('Legacy');
  expect(table('tay-open')).toMatch(/class="tay-label" aria-expanded="true"/);
});

it('keeps the switch usable when storage writes throw', () => {
  vi.stubGlobal('localStorage', { setItem() { throw new Error('blocked'); } });
  try {
    enableHints(false);
    const html = table('turn');
    expect(html).not.toContain('Matikan petunjuk');
    expect(html).not.toContain('hint-slot');
    enableHints(true);
    expect(table('turn')).toContain('Matikan petunjuk');
  } finally {
    vi.unstubAllGlobals();
    enableHints(true);
  }
});

it('keeps the warning for an unbalanced scoreboard', () => {
  const match = createMatch();
  match.koinTotal.dong = 2;
  const html = render(h(MatchScoreboard, { match, hand: 1, prevailingWind: 'dong', dealer: 'dong' }));
  expect(html).toContain('Σ +2 · tidak seimbang');
});

it('omits the clock and wildcard instructions for an untimed room without Kim', () => {
  const f = onlineAuditFixture('help');
  f.state.room = { ...f.state.room!, config: { ...f.state.room!.config, turnSeconds: null, kimMode: 'off' } };
  const html = render(h(RemoteTableView, { ...f, demo: 'help', optionsOpen: false, onOptionsOpenChange: noop, onLeave: noop }));
  expect(html).toContain('Meja ini main tanpa Kim.');
  expect(html).not.toMatch(/Waktu tetap jalan|Kim bisa menggantikan|Ketuk Tarik/);
});

it('syncs storage events and rechecks persisted decisions before writing from a stale tab', () => {
  const key = 'maciokyu.tableHints.v1';
  const target = new EventTarget();
  const changed = vi.fn();
  let stored = JSON.stringify(newHints);
  vi.stubGlobal('window', target);
  vi.stubGlobal('localStorage', { getItem: () => stored, setItem: (_: string, value: string) => { stored = value; } });
  enableHints(true);
  const unsubscribe = subscribeHints(changed);
  try {
    stored = JSON.stringify({ ...newHints, turn: 2 });
    recordAction('discard');
    expect(JSON.parse(stored).turn).toBe(3);
    stored = JSON.stringify({ ...newHints, enabled: false });
    recordAction('pass');
    expect(JSON.parse(stored)).toEqual({ ...newHints, enabled: false });
    stored = JSON.stringify(newHints);
    changed.mockClear();
    target.dispatchEvent(Object.assign(new Event('storage'), { key }));
    expect(changed).toHaveBeenCalledOnce();
  } finally {
    unsubscribe();
    vi.unstubAllGlobals();
    enableHints(true);
  }
});
