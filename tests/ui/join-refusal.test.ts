// Real Connection (fake socket), so a UI timer cannot hide behind a mocked connect().
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { ReactElement, ReactNode } from 'react';
import { BACKOFF_MS } from '../../src/net/connection';
import { loadRoom, saveRoom } from '../../src/net/room-store';
import { RemoteTable } from '../../src/net/remote-table';
import { OnlineScreen } from '../../src/ui/components/OnlineScreen';
import { roomInfo } from '../net/fake-transport';

const h = vi.hoisted(() => ({
  slots: [] as unknown[], index: 0, effects: [] as (() => unknown)[],
  account: null as null | { id: string; name: string; username: string | null; currentRoom: null },
  exit: vi.fn(),
  openAuth: vi.fn(async () => {}),
  refresh: vi.fn(async () => {}),
  leaveRoom: vi.fn(async () => {}),
}));
vi.mock('react', async original => ({
  ...await original<typeof import('react')>(),
  useState: (initial: unknown) => {
    const i = h.index++;
    if (!(i in h.slots)) h.slots[i] = typeof initial === 'function' ? (initial as () => unknown)() : initial;
    return [h.slots[i], (value: unknown) => {
      h.slots[i] = typeof value === 'function' ? (value as (prev: unknown) => unknown)(h.slots[i]) : value;
    }];
  },
  useRef: (initial: unknown) => { const i = h.index++; return h.slots[i] ??= { current: initial }; },
  useCallback: (fn: unknown) => fn,
  useEffect: (fn: () => unknown) => { h.effects.push(fn); },
  useSyncExternalStore: (_subscribe: unknown, snapshot: () => unknown) => snapshot(),
}));
vi.mock('../../src/ui/turn-alert', () => ({ startTurnAlerts: () => () => {} }));
vi.mock('../../src/net/auth', () => ({
  useAccount: () => h.account,
  openAuth: () => h.openAuth(),
  onlineLoginRequired: () => true,
  refreshAccount: () => h.refresh(),
  leaveCurrentRoom: () => h.leaveRoom(),
  authStore: { get: () => h.account },
  authHeaders: () => ({}),
  authSocket: (url: string) => new WebSocket(url),
  deviceLimitFallback: () => false,
}));

class Socket {
  static all: Socket[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onclose: ((event?: { code: number }) => void) | null = null;
  onerror: (() => void) | null = null;
  sent: { type: string; token?: string }[] = [];
  constructor(readonly url: string) { Socket.all.push(this); }
  send(data: string): void { this.sent.push(JSON.parse(data) as { type: string; token?: string }); }
  close(): void {}
  receive(message: unknown): void { this.onmessage?.({ data: JSON.stringify(message) }); }
  shut(code: number): void { this.onclose?.({ code }); }
}

const storage = {
  data: new Map<string, string>(),
  getItem(key: string) { return this.data.get(key) ?? null; },
  setItem(key: string, value: string) { this.data.set(key, String(value)); },
  removeItem(key: string) { this.data.delete(key); },
  clear() { this.data.clear(); },
};

const CODE = 'ABC234';
const TOKEN = 'seat-9';
const noop = () => {};
function render() {
  h.index = 0; h.effects = [];
  return OnlineScreen({ server: 'https://mp.example', inviteCode: CODE, resume: false, onTableChange: noop, optionsOpen: false, onOptionsOpenChange: noop, onExit: h.exit });
}
async function effects() {
  const fns = h.effects;
  for (const fn of fns) fn();
  for (let i = 0; i < 8; i++) await Promise.resolve();
}
function find(node: ReactNode, predicate: (e: ReactElement<Record<string, unknown>>) => boolean): ReactElement<Record<string, unknown>> | undefined {
  if (Array.isArray(node)) return node.map(n => find(n, predicate)).find(Boolean);
  if (!node || typeof node !== 'object' || !('props' in node)) return;
  const e = node as ReactElement<Record<string, unknown>>;
  return predicate(e) ? e : find(e.props.children as ReactNode, predicate);
}
function room() {
  const element = find(render(), e => !!e.props.table && typeof e.props.onLeave === 'function')!;
  h.effects = [];
  return (element.type as (props: unknown) => ReactElement<Record<string, unknown>>)(element.props);
}
function pumpRoom() { room(); for (const fn of h.effects) fn(); }

async function joinSeat() {
  h.account = { id: 'u', name: 'Jason', username: 'Jason', currentRoom: null };
  saveRoom({ code: CODE, token: TOKEN, name: 'Jason' });
  render(); await effects();
  render(); await effects();
  expect(Socket.all).toHaveLength(1);
  return Socket.all[0]!;
}

function refuse(socket: Socket, code: string, close: number) {
  socket.receive({ type: 'error', code, message: code === 'login_required' ? 'Masuk lagi pakai Google dulu.' : 'Tunggu semenit.' });
  socket.shut(close);
}

const hand = { type: 'view' as const, serverNow: 2, view: { phase: 'PLAYING', version: 2, match: { startedAt: 5, hands: [] }, matchOver: false } };

beforeEach(() => {
  h.slots = []; h.account = null; h.exit.mockReset(); h.openAuth.mockClear(); h.refresh.mockClear(); h.leaveRoom.mockClear();
  Socket.all = []; storage.clear();
  vi.stubGlobal('WebSocket', Socket);
  vi.stubGlobal('localStorage', storage);
  vi.stubGlobal('document', { hidden: false, visibilityState: 'visible', addEventListener: noop, removeEventListener: noop });
  vi.stubGlobal('window', {
    location: { origin: 'https://example.com', pathname: '/', search: '' },
    history: { replaceState: noop },
    matchMedia: () => ({ matches: false, addEventListener: noop, removeEventListener: noop }),
    addEventListener: noop, removeEventListener: noop,
  });
  vi.useFakeTimers();
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

it.each(['rate_limited', 'server_busy'] as const)('waits out %s on the connection backoff after close 1013', async code => {
  const first = await joinSeat();
  first.receive({ type: 'error', code, message: 'Tunggu semenit.' });
  // The close is what arms Connection. The UI must not replace that timer.
  first.shut(1013);
  pumpRoom();
  const gaps: number[] = [];
  for (let i = 0; i < BACKOFF_MS.length; i++) {
    const delay = BACKOFF_MS[i]!;
    const before = Socket.all.length;
    vi.advanceTimersByTime(delay - 1);
    expect(Socket.all).toHaveLength(before);
    vi.advanceTimersByTime(1);
    expect(Socket.all).toHaveLength(before + 1);
    gaps.push(delay);
    const next = Socket.all.at(-1)!;
    next.onopen?.();
    expect(next.sent[0]).toMatchObject({ type: 'hello', token: TOKEN });
    next.receive({ type: 'error', code, message: 'Tunggu semenit.' });
    next.shut(1013);
    pumpRoom();
  }
  expect(gaps).toEqual([...BACKOFF_MS]);
});

it('says hello again after 3s when wrong_phase leaves the socket open', async () => {
  const socket = await joinSeat();
  socket.receive({ type: 'error', code: 'wrong_phase', message: 'Tunggu sebentar.' });
  pumpRoom();
  vi.advanceTimersByTime(2999);
  expect(Socket.all).toHaveLength(1);
  vi.advanceTimersByTime(1);
  expect(Socket.all).toHaveLength(2);
  Socket.all[1]!.onopen?.();
  expect(Socket.all[1]!.sent[0]).toMatchObject({ type: 'hello', token: TOKEN });
});

it('keeps the saved seat when Ke menu leaves a refusal that passes on its own', async () => {
  const socket = await joinSeat();
  refuse(socket, 'rate_limited', 1013);
  const card = room();
  expect(card.props.refusal).toMatchObject({ kind: 'retry', message: 'Tunggu semenit.' });
  (card.props.onLeave as () => void)();
  expect(loadRoom(CODE)?.token).toBe(TOKEN);
  const open = Socket.all.length;
  vi.advanceTimersByTime(60_000);
  expect(Socket.all).toHaveLength(open);
});

it('still forgets the seat when Ke menu leaves a refusal that will not pass', async () => {
  const socket = await joinSeat();
  refuse(socket, 'room_full', 1013);
  pumpRoom();
  const card = room();
  (card.props.onLeave as () => void)();
  expect(loadRoom(CODE)).toBeNull();
});

it.each(['lobby', 'playing', 'finished'] as const)('returns to the same seat after login_required (4003) during %s', async phase => {
  const socket = await joinSeat();
  socket.receive({ type: 'welcome', token: TOKEN, seat: 'dong', host: true, serverNow: 1, name: 'Jason', room: roomInfo({ phase }) });
  if (phase !== 'lobby') socket.receive(hand);
  refuse(socket, 'login_required', 4003);
  expect(loadRoom(CODE)?.token).toBe(TOKEN);

  h.account = null;
  render(); await effects();
  expect(Socket.all).toHaveLength(1);
  const menu = find(render(), e => typeof e.props.onJoin === 'function')!;
  expect(menu.props.signIn).toBe(true);
  const note = (menu.props.account as ReactElement<{ note?: string }>).props.note;
  expect(note ?? menu.props.error).toBe('Masuk lagi pakai Google dulu.');
  expect(find(render(), e => !!e.props.table)).toBeUndefined();
  expect(Socket.all).toHaveLength(1);

  h.account = { id: 'u', name: 'Jason', username: 'Jason', currentRoom: null };
  render(); await effects();
  expect(Socket.all).toHaveLength(2);
  const again = Socket.all[1]!;
  again.onopen?.();
  expect(again.sent[0]).toMatchObject({ type: 'hello', token: TOKEN });
  again.receive({ type: 'welcome', token: TOKEN, seat: 'dong', host: true, serverNow: 3, name: 'Jason', room: roomInfo({ phase }) });
  const table = find(render(), e => !!e.props.table)!.props.table as RemoteTable;
  expect(table.getState()).toMatchObject({ joined: true, seat: 'dong', status: 'open', error: null, room: { phase } });
  expect(loadRoom(CODE)?.token).toBe(TOKEN);
});

it('keeps the table up when the socket drops without login_required', async () => {
  const socket = await joinSeat();
  socket.receive({ type: 'welcome', token: TOKEN, seat: 'dong', host: true, serverNow: 1, room: roomInfo({ phase: 'playing' }) });
  socket.receive(hand);
  socket.shut(1006);
  const tree = render();
  expect(find(tree, e => !!e.props.table)).toBeDefined();
  expect(find(tree, e => e.props.signIn === true)).toBeUndefined();
  vi.advanceTimersByTime(BACKOFF_MS[0]);
  const later = render();
  expect(find(later, e => !!e.props.table)).toBeDefined();
  expect(find(later, e => e.props.signIn === true)).toBeUndefined();
});

it('lets Keluar leave the sign-in step for the menu without dropping the seat token', async () => {
  const socket = await joinSeat();
  socket.receive({ type: 'welcome', token: TOKEN, seat: 'dong', host: true, serverNow: 1, room: roomInfo() });
  pumpRoom();
  h.account = null;
  pumpRoom();
  expect(Socket.all).toHaveLength(2);
  refuse(Socket.all[1]!, 'login_required', 4003);
  const menu = find(render(), e => typeof e.props.onJoin === 'function')!;
  expect(menu.props.signIn).toBe(true);
  expect((menu.props.account as ReactElement<{ note?: string }>).props.note ?? menu.props.error).toBe('Masuk lagi pakai Google dulu.');
  (menu.props.onBack as () => void)();
  expect(h.exit).toHaveBeenCalledOnce();
  expect(loadRoom(CODE)?.token).toBe(TOKEN);
  expect(Socket.all).toHaveLength(2);
});

it('shows the server reason when the seat belongs to another account', async () => {
  const socket = await joinSeat();
  socket.receive({ type: 'welcome', token: TOKEN, seat: 'dong', host: true, serverNow: 1, name: 'Jason', room: roomInfo({ phase: 'playing' }) });
  const message = 'Masuk pakai akun yang dipakai buat kursi ini.';
  socket.receive({ type: 'error', code: 'login_required', message });
  socket.shut(4003);
  const menu = find(render(), e => typeof e.props.onJoin === 'function')!;
  expect(menu.props.signIn).toBe(true);
  expect(menu.props.error).toBe(message);
  expect(loadRoom(CODE)?.token).toBe(TOKEN);
});
