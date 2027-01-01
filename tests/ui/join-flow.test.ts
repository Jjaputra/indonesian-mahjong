import { afterEach, describe, expect, it, vi } from 'vitest';
import { createElement as h } from 'react';
import { renderToStaticMarkup as render } from 'react-dom/server';
import { DEFAULT_ROOM_CONFIG, ROOM_CODE_ALPHABET } from '../../src/net/protocol';
import { acceptConfig } from '../../src/net/config';
import { allowanceShort, canResolveSignIn, choiceKeyTarget, codeHint, inviteGate, joinRefusal, moreRulesSummary, refusalFollowsBackoff, rejoinSignIn, rulesSummary, shake, startReason } from '../../src/ui/join-flow';
import { MenuFront } from '../../src/ui/components/MainMenu';
import { OnlineMenu } from '../../src/ui/components/OnlineMenu';
import { ConnectingCard } from '../../src/ui/components/OnlineScreen';
import { PublicTables } from '../../src/ui/components/PublicTables';
import { RoomConfigFields } from '../../src/ui/components/RoomConfigFields';
import { RoomLobby } from '../../src/ui/components/RoomLobby';
import { InviteHelp } from '../../src/ui/components/InviteHelp';
import { roomInfo } from '../net/fake-transport';

const noop = () => {};
afterEach(() => { vi.unstubAllGlobals(); acceptConfig({ loginRequired: true }); });

describe('join decisions', () => {
  const error = { id: 2, code: 'room_full' as const, message: 'Penuh.' };
  it('reads a pre-welcome error, and ignores one from a joined socket', () => {
    expect(joinRefusal(false, error)).toEqual({ kind: 'stop', message: 'Penuh.' });
    expect(joinRefusal(true, error)).toBeNull();
    expect(joinRefusal(false, error, 2)).toBeNull();
    expect(joinRefusal(false, null)).toBeNull();
    expect(joinRefusal(false, { ...error, code: 'current_room' })?.kind).toBe('signin');
    expect(refusalFollowsBackoff('rate_limited', 'reconnecting')).toBe(true);
    expect(refusalFollowsBackoff('server_busy', 'stopped')).toBe(true);
    expect(refusalFollowsBackoff('rate_limited', 'connecting')).toBe(false);
    expect(refusalFollowsBackoff('wrong_phase', 'open')).toBe(false);
    const back = { joined: true, ended: null, status: 'stopped', error: { code: 'login_required' as const } };
    expect(rejoinSignIn(back)).toBe(true);
    expect(rejoinSignIn({ ...back, status: 'reconnecting' })).toBe(false);
    expect(rejoinSignIn({ ...back, joined: false })).toBe(false);
    expect(rejoinSignIn({ ...back, error: null })).toBe(false);
  });
  it('only returns to the form when there is something left to do there', () => {
    expect(canResolveSignIn(null, true)).toBe(true);
    expect(canResolveSignIn(null, false)).toBe(false);
    expect(canResolveSignIn({ username: null }, true)).toBe(true);
    expect(canResolveSignIn({ username: 'Jason' }, true)).toBe(false);
  });
  it('gates a logged-out invite only when login is required', () => {
    const base = { code: 'ABC234', account: null, loginRequired: true, authReady: true };
    expect(inviteGate(base)).toBe('sign-in');
    expect(inviteGate({ ...base, authReady: false })).toBe('checking');
    expect(inviteGate({ ...base, account: { id: 'u' } })).toBeNull();
    expect(inviteGate({ ...base, loginRequired: false })).toBeNull();
    expect(inviteGate({ ...base, code: null })).toBeNull();
  });
  it('explains exactly the letters and digits codes never use', () => {
    const unused = 'abcdefghijklmnopqrstuvwxyz0123456789'.split('').filter(ch => codeHint(ch));
    expect(unused).toEqual(['i', 'l', 'o', '0', '1']);
    for (const ch of unused) expect(ROOM_CODE_ALPHABET).not.toContain(ch.toUpperCase());
    expect(codeHint('ABC-234 ')).toBeNull();
    expect(codeHint('AB0')).toBe('Kode room nggak pakai 0, O, 1, I, atau L.');
  });
  it('shakes, except under reduced motion', () => {
    const animate = vi.fn();
    let reduced = false;
    vi.stubGlobal('window', { matchMedia: () => ({ matches: reduced }) });
    shake({ animate } as unknown as Element);
    reduced = true;
    shake({ animate } as unknown as Element);
    shake(null);
    expect(animate).toHaveBeenCalledOnce();
    expect(Object.keys(animate.mock.calls[0]![0])).toEqual(['transform']);
  });
  it('moves a choice with arrows, wrapping at the ends', () => {
    expect(choiceKeyTarget('ArrowRight', 2, 3)).toBe(0);
    expect(choiceKeyTarget('ArrowLeft', 0, 3)).toBe(2);
    expect(choiceKeyTarget('ArrowDown', 0, 3)).toBe(1);
    expect(choiceKeyTarget('End', 0, 7)).toBe(6);
    expect(choiceKeyTarget('Tab', 0, 7)).toBeNull();
  });
  it('names every folded value and why Mulai is off', () => {
    expect(moreRulesSummary(DEFAULT_ROOM_CONFIG)).toEqual(['Min Tay 5', '16 game', 'Bot Normal', 'Penonton boleh']);
    expect(rulesSummary({ ...DEFAULT_ROOM_CONFIG, public: true, turnSeconds: null, timeLimitMinutes: 90, fillWithBots: false, allowSpectators: false }))
      .toEqual(['Meja publik', 'Kim dari tile', 'Giliran tanpa batas', 'Min Tay 5', '16 game, maks 90 menit', 'Tanpa bot', 'Tanpa penonton']);
    expect(startReason({ blocker: null, loginBlocked: false, remaining: 1 })).toBeNull();
    expect(startReason({ blocker: null, loginBlocked: false, remaining: 0 })).toBe('Jatah host hari ini abis');
    expect(startReason({ blocker: null, loginBlocked: true, remaining: 1 })).toBe('Host perlu masuk dulu');
    expect(startReason({ blocker: 'Duduk dulu buat mulai', loginBlocked: true, remaining: 0 })).toBe('Duduk dulu buat mulai');
    expect(allowanceShort({ remainingMatches: 5, bonusMatches: 2 })).toBe('Jatah sisa 3 +2');
    expect(allowanceShort({ premium: true })).toBe('Jatah: tanpa batas');
  });
});

describe('join, create and lobby screens', () => {
  const menu = { inviteCode: null, busy: false, error: null, onCreate: noop, onJoin: noop, onBack: noop };
  it('keeps Siapa gabung, Kim and Waktu giliran open and folds the rest with its values', () => {
    const html = render(h(OnlineMenu, { ...menu, initialStep: 'create' }));
    const [open, folded] = html.split('<details class="mp-fold">');
    for (const label of ['SIAPA YANG BISA GABUNG', '>Kim<', 'Waktu giliran']) expect(open).toContain(label);
    for (const label of ['Aturan lain', 'Min Tay 5 · 16 game · Bot Normal · Penonton boleh', 'Kursi kosong', 'Level bot', 'Penonton']) expect(folded).toContain(label);
    expect(open).not.toContain('Min Tay');
  });
  it('gives each choice group one Tab stop and arrow keys', () => {
    const html = render(h(RoomConfigFields, { config: DEFAULT_ROOM_CONFIG, onChange: noop }));
    expect(html.match(/tabindex="0"/g)).toHaveLength(html.match(/role="radiogroup"/g)!.length);
  });
  it('puts a wrong code under the field, and the field keeps it', () => {
    const html = render(h(OnlineMenu, { ...menu, initialStep: 'join', initialCode: 'ZZZZZZ', wrongCode: true, error: 'Room nggak ketemu.' }));
    expect(html).toContain('value="ZZZZZZ"');
    expect(html).toContain('aria-invalid="true"');
    expect(html.indexOf('Room nggak ketemu.')).toBeGreaterThan(html.indexOf('value="ZZZZZZ"'));
    expect(html.match(/Room nggak ketemu\./g)).toHaveLength(1);
  });
  it('shows the reason and Ke menu when refused, a skeleton while it can still work', () => {
    const card = (refusal: Parameters<typeof ConnectingCard>[0]['refusal']) => render(h(ConnectingCard, { code: 'ABC234', status: 'connecting', refusal, onLeave: noop }));
    const stopped = card({ kind: 'stop', message: 'Slot penonton penuh.' });
    expect(stopped).toContain('Slot penonton penuh.');
    expect(stopped).toContain('Ke menu');
    expect(stopped).not.toMatch(/Menyambung|mp-skeleton/);
    const retry = card({ kind: 'retry', message: 'Terlalu cepat.' });
    expect(retry).toContain('Menyambung ulang…');
    expect(retry).toContain('mp-skeleton');
    expect(card(null)).toContain('Batal');
  });
  it('loads the public list behind a skeleton', () => {
    const html = render(h(PublicTables, { server: 'https://mp.example', onJoin: noop, onCreate: noop, onBack: noop }));
    expect(html).toContain('mp-skeleton');
    expect(html).toMatch(/class="mp-sr">Memuat meja…/);
    expect(html).not.toContain('Belum ada meja publik.');
  });
  it.each([undefined, 'ABC234'])('has one red button on the front menu (resume: %s)', code => {
    const html = render(h(MenuFront, { onOnline: noop, onResumeRoom: noop, resumeRoomCode: code, onPremium: noop }));
    expect(html.match(/btn-primary/g)).toHaveLength(1);
    expect(html).toMatch(new RegExp(`btn-primary[^>]*><strong>${code ? 'Lanjut room' : 'Buat room'}`));
  });
  it('lists the login step in the invite help', () => {
    acceptConfig({ loginRequired: true });
    expect(render(h(InviteHelp, { onClose: noop }))).toContain('masuk pakai Google');
  });

  function lobby(names: number, isHost: boolean, extra: Partial<Parameters<typeof RoomLobby>[0]> = {}) {
    vi.stubGlobal('window', { location: { origin: 'https://example.com', pathname: '/' } });
    acceptConfig({ loginRequired: false });
    const base = roomInfo();
    const room = { ...base, seats: base.seats.map((s, i) => ({ ...s, name: i < names ? `P${i}` : null, bot: false })) };
    return render(h(RoomLobby, { room, seat: 'dong', isHost, onSit: noop, onStand: noop, onStart: noop, onConfig: noop, onLeave: noop, onToast: noop, ...extra }));
  }
  it('counts the seats, puts them first, then Mulai, then a one-line rules summary', () => {
    const html = lobby(2, true, { accountRow: h('div', { id: 'akun' }) });
    expect(html).toContain('<h2>Duduk 2/4</h2>');
    expect(html.match(/class="is-full"/g)).toHaveLength(2);
    const order = ['Duduk 2/4', 'aria-label="Kursi"', 'Bagikan', '>Mulai<', 'Ubah aturan', 'id="akun"'].map(text => html.indexOf(text));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(order.every(i => i >= 0)).toBe(true);
    expect(html).toContain(rulesSummary(roomInfo().config).join(' · '));
  });
  it('gives a joiner the summary without the controls', () => {
    const html = lobby(2, false);
    expect(html).toContain('class="mp-rules"');
    expect(html).not.toContain('Ubah aturan');
    expect(html).not.toContain('radiogroup');
  });
  it('keeps the reason on a disabled Mulai', () => {
    const room = roomInfo();
    room.config = { ...room.config, fillWithBots: false };
    room.seats = room.seats.map((s, i) => ({ ...s, name: i ? null : 'P0', bot: false }));
    expect(lobby(1, true, { room })).toMatch(/disabled=""[^>]*><strong>Mulai<\/strong><span>Butuh 4 pemain \(baru 1\)/);
  });
});
