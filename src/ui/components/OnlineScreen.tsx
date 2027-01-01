import { AccountPanel } from './AccountPanel';
import { UsernamePicker } from './UsernamePicker';
import { Modal } from './Modal';
import { openAuth, refreshAccount, useAccount, onlineLoginRequired, leaveCurrentRoom, authStore } from '../../net/auth';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import type { ConnectionStatus } from '../../net/connection';
import { canResolveSignIn, inviteGate, joinRefusal, refusalFollowsBackoff, rejoinSignIn, REFUSAL_RETRY_MS, ROOM_NOT_FOUND, type Refusal } from '../join-flow';
import { createRoom, RemoteTable } from '../../net/remote-table';
import type { RoomConfig } from '../../net/protocol';
import { forgetRoom, inviteLink, loadLastRoom, loadPlayerName, loadRoom } from '../../net/room-store';
import { PublicTables, Skeleton } from './PublicTables';
import { OnlineMenu, type OnlineStep } from './OnlineMenu';
import { RemoteTableView } from './RemoteTableView';
import '../online.css';
import { ConnectionIndicator, RoomLobby } from './RoomLobby';
import { startTurnAlerts } from '../turn-alert';

export interface OnlineScreenProps {
  server: string;
  initialStep?: OnlineStep;
  /** From `?room=CODE`. */
  inviteCode: string | null;
  /** Rejoin the stored room straight away ("Lanjutkan room" on the main menu). */
  resume: boolean;
  /** The App paints the felt theme while a game is on screen. */
  onTableChange: (onTable: boolean) => void;
  optionsOpen: boolean;
  onOptionsOpenChange: (open: boolean) => void;
  onExit: () => void;
}

interface Join { code: string; name: string; token?: string; config?: RoomConfig; switchRoom?: boolean }

const emptyStore = () => () => {};

const LOGIN_TO_CREATE = 'Masuk pakai Google dulu, baru buat room.';
const signInNote = (code: string) => `Masuk pakai Google buat gabung ke room ${code}`;

export { AccountPanel };

/** Waiting for `welcome`: a skeleton while it can still work, the server's reason once it says no. */
export function ConnectingCard({ code, status, refusal, onLeave }: { code: string; status: ConnectionStatus; refusal: Refusal | null; onLeave: () => void }) {
  const waiting = !refusal || refusal.kind === 'retry';
  return (
    <main className="main-menu">
      <section className="menu-card mp-card" role="status">
        <p className="menu-eyebrow">Room {code}</p>
        <h2>{!waiting ? 'Nggak bisa gabung' : refusal || status === 'reconnecting' ? 'Menyambung ulang…' : 'Menyambung…'}</h2>
        {refusal && <p className="mp-error" role="alert">{refusal.message}</p>}
        {waiting && <Skeleton rows={4} />}
        <div className="menu-choices"><button type="button" className="btn menu-choice" onClick={onLeave}><strong>{refusal ? 'Ke menu' : 'Batal'}</strong></button></div>
      </section>
    </main>
  );
}

export function SeatRolls({ table }: { table: RemoteTable }) {
  const state = table.getState();
  const dice = state.room!.seatDice!;
  const [, tick] = useState(0);
  useEffect(() => { const id = setInterval(() => tick(n => n + 1), 250); return () => clearInterval(id); }, []);
  const done = dice.settledAt !== null;
  const seconds = Math.max(0, Math.ceil((dice.deadline - table.serverNow()) / 1000));
  const canRoll = state.seat && !dice.dice[state.seat] && !done;
  return <main className="main-menu"><section className="menu-card mp-card online-seating"><ConnectionIndicator {...state} /><h2>Kocok kursi</h2>
    <p>{done ? 'Kursi udah ditentukan. Match mulai bentar lagi.' : `Total tertinggi jadi Dong, kalau seri kocok ulang. Sisa ${seconds} detik`}</p>
    <ul>{(done ? dice.groups.flat() : state.room!.seats.map(s => s.seat)).map((seat, i) => {
      const person = state.room!.seats.find(s => s.seat === seat);
      const roll = dice.dice[seat];
      return <li key={seat} className={seat === state.seat ? 'is-self' : undefined}><strong>{person?.name ?? 'Bot'}{seat === state.seat && ' (kamu)'}</strong><span>{roll ? roll.map(n => '⚀⚁⚂⚃⚄⚅'[n - 1]).join(' ') : 'Nunggu…'}</span><b>{roll ? roll.reduce((a, b) => a + b, 0) : '-'}</b>{done && <em>{['Dong', 'Nan', 'Xi', 'Bei'][i]}</em>}</li>;
    })}</ul>
    {canRoll && <button type="button" className="btn btn-gold online-roll" onClick={() => table.rollSeats()}>Kocok dadu</button>}
  </section></main>;
}

function RoomScreen({ table, optionsOpen, onOptionsOpenChange, onLeave, toast, accountRow }: { table: RemoteTable; optionsOpen: boolean; onOptionsOpenChange: (open: boolean) => void; onLeave: () => void; toast: (text: string) => void; accountRow: ReactNode }) {
  const state = useSyncExternalStore(table.subscribe, table.getState, table.getState);
  const account = useAccount();
  const accountId = account?.id ?? null;
  const priorAccount = useRef(accountId);
  useEffect(() => {
    if (priorAccount.current !== accountId) { priorAccount.current = accountId; table.connect(); }
  }, [accountId, table]);
  useEffect(() => startTurnAlerts(table), [table]);
  useEffect(() => {
    const visible = () => { if (document.visibilityState === 'visible') table.onVisible(); };
    document.addEventListener('visibilitychange', visible);
    return () => document.removeEventListener('visibilitychange', visible);
  }, [table]);
  // Before `welcome` the card shows the reason; afterwards it is a toast.
  // A stopped login_required leaves this screen for the sign-in step, so it is not also a toast.
  useEffect(() => { if (state.error && state.joined && state.error.code !== 'login_required') toast(state.error.message); }, [state.error, toast]);
  const seenJoined = useRef(0);
  if (state.joined && state.error) seenJoined.current = state.error.id;
  const refusal = joinRefusal(state.joined, state.error, seenJoined.current);
  useEffect(() => {
    if (refusal?.kind === 'stop') table.disconnect();
    // Close 1013 already scheduled Connection's backoff. connect() would cancel it and open at once.
    if (refusal?.kind !== 'retry' || refusalFollowsBackoff(state.error?.code, state.status)) return;
    const code = state.error?.code;
    const timer = setTimeout(() => {
      if (refusalFollowsBackoff(code, table.getState().status)) return;
      table.connect();
    }, REFUSAL_RETRY_MS);
    return () => clearTimeout(timer);
  }, [refusal?.kind, state.error?.id, state.error?.code, state.status, state.joined, table]);
  // Once in, the address bar keeps only the clean invite link, so a reload or a shared tab URL rejoins this room.
  useEffect(() => {
    if (state.joined) try { window.history.replaceState(null, '', inviteLink(table.code, window.location)); } catch { /* sandboxed frame */ }
  }, [state.joined, table.code]);

  if (state.ended === 'replaced' || state.ended === 'room_closed' || state.ended === 'kicked') {
    return (
      <main className="main-menu">
        <section className="menu-card mp-card" role="alert">
          <h2>{state.ended === 'replaced' ? 'Room ini dibuka di tab atau HP lain' : state.ended === 'kicked' ? 'Kamu dikeluarkan dari room ini.' : 'Room ditutup'}</h2>
          <p className="muted">{state.ended === 'replaced' ? 'Kursi kamu sekarang dipakai di sana. Tutup tab ini atau balik ke menu.' : state.ended === 'kicked' ? 'Nggak bisa gabung lagi sampai room ditutup.' : 'Room ini ditutup host.'}</p>
          {state.ended === 'replaced' && <button type="button" className="btn btn-gold" onClick={() => table.reclaim()}>Ambil lagi kursi</button>}
          <div className="menu-choices"><button type="button" className="btn btn-primary menu-choice" onClick={onLeave}><strong>Ke menu</strong></button></div>
        </section>
      </main>
    );
  }
  if (!state.joined || !state.room) return <ConnectingCard code={table.code} status={state.status} refusal={refusal} onLeave={onLeave} />;
  return (
    <>
      {state.room.phase === 'seating' && state.room.seatDice ? <SeatRolls table={table} /> : state.view && state.room.phase !== 'lobby'
        ? <RemoteTableView table={table} state={state} optionsOpen={optionsOpen} onOptionsOpenChange={onOptionsOpenChange} onLeave={onLeave} />
        : <RoomLobby connection={state} room={state.room} seat={state.seat} isHost={table.isHost} dailyLimitStorage={table.dailyLimitStorage} onSit={seat => table.sit(seat)} onKick={name => table.kick(name)} onStand={() => table.stand()} onStart={() => table.start()} onConfig={config => table.setConfig(config)} onLeave={onLeave} onToast={toast} accountRow={accountRow} />}
    </>
  );
}

export function OnlineScreen({ server, inviteCode, resume, initialStep, onTableChange, optionsOpen, onOptionsOpenChange, onExit }: OnlineScreenProps) {
  const account = useAccount();
  const [step, setStep] = useState(initialStep);
  const [createPublic, setCreatePublic] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [queuedCreate, setQueuedCreate] = useState<{ config: RoomConfig; name: string } | null>(null);
  const [pendingCreate, setPendingCreate] = useState<{ config: RoomConfig; name: string } | null>(null);
  const [pendingJoin, setPendingJoin] = useState<Join | null>(null);
  const [switchJoin, setSwitchJoin] = useState<Join | null>(null);
  const [table, setTable] = useState<RemoteTable | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const clearAuthError = useCallback(() => setAuthError(null), []);
  useEffect(() => { void openAuth(server).catch(() => setAuthError('Gagal masuk. Coba lagi.')).finally(() => setAuthReady(true)); }, [server]);
  // The login reminder from an earlier Buat room no longer applies once someone is logged in.
  useEffect(() => { if (account) setError(e => e === LOGIN_TO_CREATE ? null : e); }, [account?.id]);
  const [toastText, setToastText] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [lastRoom, setLastRoom] = useState(() => loadLastRoom());
  /** Keeps a mistyped code in the field after the server says the room doesn't exist. */
  const triedCode = useRef('');

  const toast = useCallback((text: string) => {
    setToastText(text);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToastText(null), 2600);
  }, []);
  useEffect(() => () => { if (toastTimer.current) clearTimeout(toastTimer.current); }, []);

  const join = useCallback((j: Join) => {
    const current = authStore.get();
    const continuing = !!j.token || (current?.currentRoom?.code === j.code && current.currentRoom.phase === 'playing');
    if ((!current && onlineLoginRequired()) || (current && !current.username && !continuing)) { setPendingJoin(j); return; }
    if (!j.switchRoom && current?.currentRoom && current.currentRoom.code !== j.code) { setSwitchJoin(j); return; }
    setError(null);
    triedCode.current = j.code;
    const next = new RemoteTable({ server, code: j.code, name: current?.username ?? j.name, token: j.token, initialConfig: j.config, switchRoom: j.switchRoom });
    next.connect();
    setTable(next);
  }, [server, account]);

  // Explicit leave releases the account's seat.
  const leave = useCallback(() => {
    const snap = table?.getState();
    const seated = snap?.joined && snap.seat && !snap.ended;
    // A refusal that passes on its own (the backoff, or a later hello) keeps the stored seat.
    const keepToken = !!snap && joinRefusal(snap.joined, snap.error)?.kind === 'retry';
    if (snap?.ended !== 'replaced') {
      table?.leave();
      if (account && table && !keepToken) forgetRoom(table.code);
    }
    if (account && seated && table) void leaveCurrentRoom(table.code).catch(() => {});
    setTable(null);
    setLastRoom(loadLastRoom());
    try { window.history.replaceState(null, '', window.location.pathname); } catch { /* sandboxed frame */ }
    onExit();
  }, [table, account, onExit]);

  // A stored seat for the invited room (or "Lanjutkan room") rejoins directly instead of showing the form.
  const autoJoined = useRef(false);
  useEffect(() => {
    if (table || (autoJoined.current && !pendingJoin) || !authReady) return;
    if (pendingJoin && ((!account && onlineLoginRequired()) || (account && !account.username))) return;
    const code = pendingJoin?.code ?? inviteCode ?? (resume ? account ? account.currentRoom?.code : loadLastRoom()?.code : null);
    if (!code) return;
    const stored = loadRoom(code);
    if (account && !account.username && !stored?.token && !(account.currentRoom?.code === code && account.currentRoom.phase === 'playing')) return;
    if (!account && !stored && !pendingJoin) return;
    autoJoined.current = true;
    // A logged-out Gabung from the public list leaves the name empty, so the account name wins after sign-in.
    join({ code, name: pendingJoin?.name || stored?.name || account?.username || 'Pemain', token: stored?.token });
    if (account || !onlineLoginRequired()) setPendingJoin(null);
  }, [inviteCode, resume, join, account, authReady, pendingJoin, table]);

  useEffect(() => () => table?.disconnect(), [table]);

  // The server says the room is gone: forget it and explain on the menu.
  const ended = useSyncExternalStore(table?.subscribe ?? emptyStore, () => table?.getState().ended ?? null, () => null);
  useEffect(() => {
    if (ended !== 'room_not_found' || !table) return;
    forgetRoom(table.code);
    setTable(null);
    setLastRoom(loadLastRoom());
    setError(ROOM_NOT_FOUND);
  }, [ended, table]);

  const state = useSyncExternalStore(table?.subscribe ?? emptyStore, () => table?.getState() ?? null, () => null);
  useEffect(() => {
    if (state?.error?.code === 'current_room' && !state.joined && table) {
      table.disconnect(); setTable(null);
      void refreshAccount().then(() => setSwitchJoin({ code: table.code, name: table.playerName })).catch(() => setError(state.error!.message));
    }
    if ((state?.error?.code === 'login_required' || state?.error?.code === 'username_required') && !state.joined && table) {
      const retry = { code: table.code, name: table.playerName };
      // Only go back to the form when the player can fix it there; otherwise the card keeps the server's reason.
      void refreshAccount().catch(() => {}).then(() => {
        if (!canResolveSignIn(authStore.get(), onlineLoginRequired())) return;
        setPendingJoin(retry);
        table.disconnect(); setTable(null); autoJoined.current = false;
      });
    }
  }, [state?.error, state?.joined, table]);
  // Login while this room is on screen: connect() restarts the stopped socket and says hello with the saved token.
  const accountId = account?.id ?? null;
  const accountWas = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    const previous = accountWas.current;
    accountWas.current = accountId;
    if (previous === undefined || previous === accountId || !accountId || !table) return;
    const snap = table.getState();
    if (snap.joined && !snap.ended && snap.status === 'stopped' && snap.error?.code === 'login_required') table.connect();
  }, [accountId, table]);
  const rejoin = rejoinSignIn(state);
  const onTable = !rejoin && !!state?.view && state.room?.phase !== 'lobby' && state.ended === null;
  useEffect(() => { onTableChange(onTable); }, [onTable, onTableChange]);
  useEffect(() => () => onTableChange(false), [onTableChange]);

  const resumeRoom = account?.currentRoom ? { code: account.currentRoom.code, name: account.username ?? 'Pemain', token: loadRoom(account.currentRoom.code)?.token ?? '' } : account ? null : lastRoom;
  const create = async (config: RoomConfig, name: string, replace = false) => {
    if (!account && onlineLoginRequired()) { setQueuedCreate({ config, name }); setError(LOGIN_TO_CREATE); return; }
    if (account && !account.username) { setQueuedCreate({ config, name }); return; }
    await refreshAccount().catch(() => {});
    if (!replace && authStore.get()?.currentRoom) { setPendingCreate({ config, name }); return; }
    setBusy(true);
    setError(null);
    try {
      const code = await createRoom(server, undefined, replace);
      setPendingCreate(null);
      // The server already moved the account to the new room; don't offer the old one again.
      await refreshAccount().catch(() => {});
      join({ code, name, config, switchRoom: replace || undefined });
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Room belum jadi. Coba lagi.');
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (!queuedCreate || !authReady || !account?.username) return;
    setQueuedCreate(null);
    void create(queuedCreate.config, account.username);
  }, [queuedCreate, authReady, account?.username]);

  if (authReady && account && !account.username && !table) return <UsernamePicker />;

  const showPublic = step === 'public' && !inviteCode && !rejoin;
  const roomCode = inviteCode ?? pendingJoin?.code ?? (rejoin ? table?.code ?? null : null);
  const gate = showPublic ? null : inviteGate({ code: roomCode, account, loginRequired: onlineLoginRequired(), authReady });
  const signIn = gate === 'sign-in' || rejoin;
  // The server's sentence says why: an expired login, or a seat that belongs to another account.
  const rejoinReason = rejoin ? state!.error!.message : null;
  const note = rejoinReason ? (account ? undefined : rejoinReason) : signIn && roomCode ? signInNote(roomCode) : undefined;
  const panel = (note?: string) => <AccountPanel compact note={note} onError={setAuthError} onClear={clearAuthError} error={authError} />;

  return (
    <>
      {switchJoin && account?.currentRoom && <Modal title="Kursi masih aktif" onClose={() => setSwitchJoin(null)} footer={<><button type="button" className="btn" onClick={() => { setSwitchJoin(null); join({ code: account.currentRoom!.code, name: account.username ?? 'Pemain' }); }}>Lanjut {account.currentRoom.code}</button><button type="button" className="btn btn-primary" onClick={() => { const next = switchJoin; setSwitchJoin(null); join({ ...next, switchRoom: true }); }}>Gabung {switchJoin.code}</button></>}><div className="mp-confirm"><p><strong>Kamu masih duduk di room {account.currentRoom.code}.</strong></p><p>Kalau kamu dapet kursi di {switchJoin.code}, kursi kamu di {account.currentRoom.code} dilepas. Kalau cuma nonton, kursi lama tetap aman.</p></div></Modal>}
      {pendingCreate && <Modal title="Room masih aktif" onClose={() => setPendingCreate(null)} footer={<><button type="button" className="btn" onClick={() => { setPendingCreate(null); if (resumeRoom) join(resumeRoom); }}>Lanjut</button><button type="button" className="btn btn-primary" disabled={busy} onClick={() => { void create(pendingCreate.config, pendingCreate.name, true); }}>Buat room baru</button></>}><div className="mp-confirm"><p><strong>Kamu masih punya room {resumeRoom?.code}.</strong></p><p>Buat room baru bakal ngelepas kursi kamu di room itu.</p></div></Modal>}
      {table && !rejoin && state?.view && state.room?.phase === 'finished' && <div className="mp-account-standalone"><AccountPanel onError={setAuthError} onClear={clearAuthError} error={authError} /></div>}
      {table && !rejoin && error && <p className="mp-error" role="alert">{error}</p>}
      {table && !rejoin
        ? <RoomScreen table={table} optionsOpen={optionsOpen} onOptionsOpenChange={onOptionsOpenChange} onLeave={leave} toast={toast} accountRow={panel()} />
        : showPublic ? <PublicTables server={server} onBack={onExit} onCreate={() => { setCreatePublic(true); setStep('create'); }} onJoin={code => join({ code, name: account?.username ?? (onlineLoginRequired() ? '' : loadPlayerName() || 'Pemain'), token: loadRoom(code)?.token })} account={<>{error && <p className="mp-error" role="alert">{error}</p>}{panel(pendingJoin ? signInNote(pendingJoin.code) : undefined)}</>} />
        : gate === 'checking' ? <ConnectingCard code={roomCode!} status="connecting" refusal={null} onLeave={leave} />
        : <OnlineMenu username={account ? account.username ?? null : undefined} inviteCode={rejoin ? null : inviteCode} initialCode={triedCode.current} initialStep={step} initialPublic={createPublic} busy={busy} error={account && rejoinReason ? rejoinReason : error}
            signIn={signIn} wrongCode={error === ROOM_NOT_FOUND && !rejoin}
            account={panel(note)}
            onCreate={create} onJoin={(code, name) => join({ code, name, token: loadRoom(code)?.token })}
            onBack={onExit} />}
      {toastText && <div className="mp-toast-wrap"><p className="mp-toast" role="status">{toastText}</p></div>}
    </>
  );
}
