import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { ReactElement, ReactNode } from 'react';

const h = vi.hoisted(() => ({
  slots: [] as unknown[], index: 0, effects: [] as (() => unknown)[],
  account: null as null | { id: string; name: string; username: string | null; currentRoom: { code: string; phase?: string } | null },
  tables: [] as { code: string; options: { switchRoom?: boolean }; state: Record<string, unknown>; leave: ReturnType<typeof vi.fn>; connect: ReturnType<typeof vi.fn>; disconnect: ReturnType<typeof vi.fn> }[],
  lastRoom: null as null | { code: string; name: string; token: string },
  exit: vi.fn(),
  openAuth: vi.fn(), leaveRoom: vi.fn(), createRoom: vi.fn(),
}));
vi.mock('react', async original => ({
  ...await original<typeof import('react')>(),
  useState: (initial: unknown) => {
    const i = h.index++;
    if (!(i in h.slots)) h.slots[i] = typeof initial === 'function' ? initial() : initial;
    return [h.slots[i], (value: unknown) => { h.slots[i] = value; }];
  },
  useRef: (initial: unknown) => { const i = h.index++; return h.slots[i] ??= { current: initial }; },
  useCallback: (fn: unknown) => fn,
  useEffect: (fn: () => unknown) => { h.effects.push(fn); },
  useSyncExternalStore: (_subscribe: unknown, snapshot: () => unknown) => snapshot(),
}));
vi.mock('../../src/ui/turn-alert', () => ({ startTurnAlerts: () => () => {} }));
vi.mock('../../src/net/auth', () => ({
  useAccount: () => h.account, openAuth: h.openAuth, onlineLoginRequired: () => true,
  refreshAccount: async () => {}, leaveCurrentRoom: h.leaveRoom,
  authStore: { get: () => h.account },
}));
vi.mock('../../src/net/room-store', async original => ({
  ...await original<typeof import('../../src/net/room-store')>(),
  loadLastRoom: () => h.lastRoom, loadRoom: (code: string) => h.lastRoom?.code === code ? h.lastRoom : null,
}));
vi.mock('../../src/net/remote-table', () => ({
  createRoom: h.createRoom,
  RemoteTable: class {
    code: string; state = { joined: false, seat: null, ended: null }; leave = vi.fn();
    constructor(readonly options: { code: string; switchRoom?: boolean }) { this.code = options.code; h.tables.push(this); }
    connect = vi.fn(); disconnect = vi.fn(); subscribe = () => () => {}; subscribeActions = () => () => {}; getState = () => this.state;
  },
}));
import App from '../../src/App';
import { MainMenu } from '../../src/ui/components/MainMenu';
import { OnlineScreen } from '../../src/ui/components/OnlineScreen';
import { Modal } from '../../src/ui/components/Modal';
import { REFUSAL_RETRY_MS } from '../../src/ui/join-flow';

const noop = () => {};
function render(inviteCode: string | null = 'GHJKLM', resume = false) {
  h.index = 0; h.effects = [];
  return OnlineScreen({ server: 'https://mp.example', inviteCode, resume, onTableChange: noop, optionsOpen: false, onOptionsOpenChange: noop, onExit: h.exit });
}
async function effects() { for (const fn of h.effects) fn(); for (let i = 0; i < 6; i++) await Promise.resolve(); }
function find(node: ReactNode, predicate: (e: ReactElement<Record<string, unknown>>) => boolean): ReactElement<Record<string, unknown>> | undefined {
  if (Array.isArray(node)) return node.map(n => find(n, predicate)).find(Boolean);
  if (!node || typeof node !== 'object' || !('props' in node)) return;
  const e = node as ReactElement<Record<string, unknown>>;
  return predicate(e) ? e : find(e.props.children as ReactNode, predicate);
}
beforeEach(() => { h.slots = []; h.tables = []; h.account = null; h.lastRoom = null; h.exit.mockReset(); h.openAuth.mockReset().mockResolvedValue(undefined); h.leaveRoom.mockReset().mockResolvedValue(undefined); });
afterEach(() => { vi.clearAllMocks(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

it('autojoins the retained invite after failed auth startup followed by Google sign-in', async () => {
  h.openAuth.mockRejectedValue(new Error('offline'));
  render(); await effects(); expect(h.tables).toHaveLength(0);
  h.account = { id: 'u', name: 'Jason', username: 'Jason', currentRoom: null };
  render(); await effects(); expect(h.tables[0]?.code).toBe('GHJKLM');
});

it.each([
  { joined: false, seat: null, ended: null },
  { joined: true, seat: null, ended: null },
  { joined: true, seat: 'dong', ended: 'replaced' },
  { joined: true, seat: 'dong', ended: 'room_closed' },
  { joined: true, seat: 'dong', ended: null },
])('only calls account leave for an active seated exit: %j', async state => {
  h.account = { id: 'u', name: 'Jason', username: 'Jason', currentRoom: null };
  render(); await effects(); render(); await effects();
  Object.assign(h.tables[0]!.state, state);
  const element = find(render(), e => !!e.props.table && typeof e.props.onLeave === 'function')!;
  (element.props.onLeave as () => void)();
  expect(h.exit).toHaveBeenCalledOnce();
  if (state.joined && state.seat && !state.ended) expect(h.leaveRoom).toHaveBeenCalledWith('GHJKLM');
  else expect(h.leaveRoom).not.toHaveBeenCalled();
});

it('offers continue A or confirmed join B before opening another room', async () => {
  h.account = { id: 'u', name: 'Jason', username: 'Jason', currentRoom: { code: 'ABCDEF' } };
  render(); await effects(); render(); await effects();
  expect(h.tables).toHaveLength(0);
  const dialog = find(render(), e => e.type === Modal)!;
  expect(dialog).toBeDefined();
  const button = find(dialog.props.footer as ReactNode, e => e.type === 'button' && (e.props.children as unknown[])?.[0] === 'Gabung ')!;
  (button.props.onClick as () => void)();
  expect(h.tables[0]?.code).toBe('GHJKLM');
  expect(h.tables[0]?.options.switchRoom).toBe(true);
});


it('keeps the old room when Buat room baru fails', async () => {
  h.account = { id: 'u', name: 'Jason', username: 'Jason', currentRoom: { code: 'ABCDEF' } };
  h.createRoom.mockRejectedValueOnce(new Error('Server sibuk. Coba lagi.'));
  const menu = find(render(null), e => typeof e.props.onCreate === 'function')!;
  await (menu.props.onCreate as (config: object, name: string) => Promise<void>)({}, 'Jason');
  const dialog = find(render(null), e => e.type === Modal)!;
  const button = find(dialog.props.footer as ReactNode, e => e.type === 'button' && e.props.children === 'Buat room baru')!;
  (button.props.onClick as () => void)();
  for (let i = 0; i < 12; i++) await Promise.resolve();
  expect(h.createRoom).toHaveBeenCalledWith('https://mp.example', undefined, true);
  expect(h.leaveRoom).not.toHaveBeenCalled(); expect(h.tables).toHaveLength(0);
  expect(h.account.currentRoom?.code).toBe('ABCDEF');
  const result = render(null);
  expect(find(result, e => typeof e.props.onCreate === 'function')!.props.error).toBe('Server sibuk. Coba lagi.');
});

it('opens the new room after Buat room baru succeeds instead of offering the old one', async () => {
  h.account = { id: 'u', name: 'Jason', username: 'Jason', currentRoom: { code: 'ABCDEF' } };
  h.createRoom.mockResolvedValueOnce('NPQRST');
  const menu = find(render(null), e => typeof e.props.onCreate === 'function')!;
  await (menu.props.onCreate as (config: object, name: string) => Promise<void>)({}, 'Jason');
  const dialog = find(render(null), e => e.type === Modal)!;
  (find(dialog.props.footer as ReactNode, e => e.type === 'button' && e.props.children === 'Buat room baru')!.props.onClick as () => void)();
  for (let i = 0; i < 12; i++) await Promise.resolve();
  expect(h.tables.map(t => t.code)).toEqual(['NPQRST']);
  expect(h.tables[0]!.options.switchRoom).toBe(true);
  expect(find(render(null), e => e.type === Modal)).toBeUndefined();
});

it('stops the socket before account leave and shows the menu immediately for a completed match', async () => {
  h.account = { id: 'u', name: 'Jason', username: 'Jason', currentRoom: null };
  render(); await effects(); render(); await effects();
  Object.assign(h.tables[0]!.state, { joined: true, seat: 'dong', ended: null, view: { matchOver: true } });
  let complete!: () => void;
  h.leaveRoom.mockImplementationOnce(() => new Promise<void>(resolve => { complete = resolve; }));
  const element = find(render(), e => !!e.props.table && typeof e.props.onLeave === 'function')!;
  const leaving = (element.props.onLeave as () => Promise<void>)();
  expect(h.tables[0]!.leave).toHaveBeenCalledOnce();
  expect(h.tables[0]!.leave.mock.invocationCallOrder[0]).toBeLessThan(h.leaveRoom.mock.invocationCallOrder[0]!);
  expect(find(render(), e => !!e.props.table)).toBeUndefined();
  complete(); await leaving;
  expect(h.tables[0]!.leave).toHaveBeenCalledOnce();
  expect(find(render(), e => !!e.props.table)).toBeUndefined();
});

it('still returns to the menu if account leave fails', async () => {
  h.account = { id: 'u', name: 'Jason', username: 'Jason', currentRoom: null };
  render(); await effects(); render(); await effects();
  Object.assign(h.tables[0]!.state, { joined: true, seat: 'dong', ended: null, view: { matchOver: true } });
  h.leaveRoom.mockRejectedValueOnce(new Error('offline'));
  const element = find(render(), e => !!e.props.table && typeof e.props.onLeave === 'function')!;
  await (element.props.onLeave as () => Promise<void>)();
  expect(h.tables[0]!.leave).toHaveBeenCalledOnce();
  expect(find(render(), e => !!e.props.table)).toBeUndefined();
});


it('retains a logged-out stored-room resume, shows its login prompt and joins after sign-in', async () => {
  h.lastRoom = { code: 'ABC234', name: 'Jason', token: 'saved-seat' };
  render(null, true); await effects();
  render(null, true); await effects();
  const menu = find(render(null, true), e => typeof e.props.onJoin === 'function')!;
  expect(menu.props.signIn).toBe(true);
  expect((menu.props.account as ReactElement<{ note: string }>).props.note).toBe('Masuk pakai Google buat gabung ke room ABC234');
  await effects();
  expect(h.tables).toHaveLength(0);
  h.account = { id: 'u', name: 'Jason', username: 'Jason', currentRoom: null };
  render(null, true); await effects();
  expect(h.tables).toHaveLength(1);
  expect(h.tables[0]!.options).toMatchObject({ code: 'ABC234', name: 'Jason', token: 'saved-seat' });
  render(null, true); await effects();
  expect(h.tables).toHaveLength(1);
});


it.each(['invite', 'resume'])('App clears the %s destination after returning to the front menu', source => {
  vi.stubEnv('VITE_MP_SERVER', 'https://mp.example');
  vi.stubGlobal('window', { location: { search: source === 'invite' ? '?room=ABC234' : '' }, matchMedia: () => ({ matches: false }) });
  const app = () => { h.index = 0; h.effects = []; return App(); };
  if (source === 'resume') {
    const menu = find(app(), e => e.type === MainMenu)!;
    (menu.props.onResumeRoom as () => void)();
  }
  const online = find(app(), e => e.type === OnlineScreen)!;
  expect(online.props[source === 'invite' ? 'inviteCode' : 'resume']).toBe(source === 'invite' ? 'ABC234' : true);
  (online.props.onExit as () => void)();
  const menu = find(app(), e => e.type === MainMenu)!;
  expect(menu).toBeDefined();
  (menu.props.onOnline as (step: string) => void)('create');
  const fresh = find(app(), e => e.type === OnlineScreen)!;
  expect(fresh.props.inviteCode).toBeNull();
  expect(fresh.props.resume).toBe(false);
  expect(fresh.props.initialStep).toBe('create');
});

it('blocks an invite until the account picks a username, then continues to that room', async () => {
  h.account = { id: 'u', name: 'Private', username: null, currentRoom: null };
  render(); await effects();
  const picker = render(); await effects();
  expect((picker.type as { name?: string }).name).toBe('UsernamePicker');
  expect(h.tables).toHaveLength(0);
  h.account = { ...h.account, username: 'Tomok' };
  render(); await effects();
  expect(h.tables[0]?.options).toMatchObject({ code: 'GHJKLM', name: 'Tomok' });
});

it('resumes the existing match without a username so the picker does not interrupt play', async () => {
  h.account = { id: 'u', name: '', username: null, currentRoom: { code: 'ABC234', phase: 'playing' } };
  render(null, true); await effects();
  render(null, true); await effects();
  expect(h.tables[0]?.code).toBe('ABC234');
});

it('continues an explicit create attempt after login and username selection', async () => {
  h.createRoom.mockReset().mockResolvedValue('ABC234');
  render(null); await effects();
  const menu = find(render(null), e => typeof e.props.onCreate === 'function')!;
  await (menu.props.onCreate as (config: object, name: string) => Promise<void>)({ public: true }, 'Device name');
  h.account = { id: 'u', name: '', username: null, currentRoom: null };
  render(null); await effects();
  expect(h.createRoom).not.toHaveBeenCalled();
  h.account = { ...h.account, username: 'Tomok' };
  render(null); await effects();
  expect(h.createRoom).toHaveBeenCalledOnce();
  expect(h.tables[0]?.options).toMatchObject({ code: 'ABC234', name: 'Tomok', initialConfig: { public: true } });
});

it('shows only the login for a logged-out invite, then joins by itself', async () => {
  render(); await effects();
  const menu = find(render(), e => typeof e.props.onJoin === 'function')!;
  expect(menu.props.signIn).toBe(true);
  expect((menu.props.account as ReactElement<{ note: string }>).props.note).toBe('Masuk pakai Google buat gabung ke room GHJKLM');
  h.account = { id: 'u', name: 'Jason', username: 'Jason', currentRoom: null };
  render(); await effects();
  expect(h.tables[0]?.code).toBe('GHJKLM');
});

/** Join the invite, give the table a pre-welcome error, then run the room screen's effects. */
async function refused(code: string, status = 'connecting') {
  vi.stubGlobal('document', { addEventListener: noop, removeEventListener: noop });
  h.account = { id: 'u', name: 'Jason', username: 'Jason', currentRoom: null };
  render(); await effects(); render(); await effects();
  const table = h.tables[0]!;
  table.state = { ...table.state, status, error: { id: 1, code, message: 'Alasan server.' } };
  const room = () => {
    const element = find(render(), e => !!e.props.table && typeof e.props.onLeave === 'function')!;
    h.effects = [];
    return (element.type as (props: unknown) => ReactElement<Record<string, unknown>>)(element.props);
  };
  return { table, room };
}

it.each(['room_full', 'bad_message'])('stops retrying after %s and keeps the reason in the card', async code => {
  const { table, room } = await refused(code);
  table.connect.mockClear();
  const card = room(); await effects();
  expect(card.props.refusal).toEqual({ kind: 'stop', message: 'Alasan server.' });
  expect(table.disconnect).toHaveBeenCalled();
  expect(table.connect).not.toHaveBeenCalled();
});

it('says hello again after 3s when wrong_phase leaves the socket open', async () => {
  const { table, room } = await refused('wrong_phase', 'connecting');
  table.connect.mockClear();
  vi.useFakeTimers();
  const card = room(); await effects();
  expect(card.props.refusal).toMatchObject({ kind: 'retry' });
  vi.advanceTimersByTime(REFUSAL_RETRY_MS);
  vi.useRealTimers();
  expect(table.connect).toHaveBeenCalledOnce();
  expect(table.disconnect).not.toHaveBeenCalled();
});

it.each(['rate_limited', 'server_busy'])('does not call connect over a closed %s socket', async code => {
  const { table, room } = await refused(code, 'reconnecting');
  table.connect.mockClear();
  vi.useFakeTimers();
  const card = room(); await effects();
  expect(card.props.refusal).toMatchObject({ kind: 'retry' });
  vi.advanceTimersByTime(REFUSAL_RETRY_MS);
  vi.useRealTimers();
  expect(table.connect).not.toHaveBeenCalled();
  expect(table.disconnect).not.toHaveBeenCalled();
});

it('does not loop when a signed-in player is told to log in (a seat that belongs to another account)', async () => {
  const { table } = await refused('login_required');
  for (let i = 0; i < 3; i++) { render(); await effects(); }
  expect(h.tables).toHaveLength(1);
  expect(table.disconnect).not.toHaveBeenCalled();
});

it('goes back to the login screen when the session really expired', async () => {
  const { table } = await refused('login_required');
  h.account = null;
  render(); await effects();
  expect(table.disconnect).toHaveBeenCalled();
  expect(find(render(), e => typeof e.props.onJoin === 'function')!.props.signIn).toBe(true);
});

it('returns a wrong code to the join form, with the code still in the field', async () => {
  h.account = { id: 'u', name: 'Jason', username: 'Jason', currentRoom: null };
  render(); await effects(); render(); await effects();
  h.tables[0]!.state = { ...h.tables[0]!.state, ended: 'room_not_found' };
  render(); await effects();
  const menu = find(render(), e => typeof e.props.onJoin === 'function')!;
  expect(menu.props).toMatchObject({ wrongCode: true, initialCode: 'GHJKLM', error: 'Room nggak ketemu. Cek lagi kodenya atau minta link baru.' });
});
