/** Real RoomDO adapters and router over one SQLite "D1" with every migration, plus fault injection. */
import { DatabaseSync } from 'node:sqlite';
import { readdirSync, readFileSync } from 'node:fs';
import { expect, vi } from 'vitest';
import { tokenHash, type Database, type Statement } from '../../server/auth';
import type { Room, RoomData, Socket } from '../../server/room';
import worker, { type Env } from '../../server/router';
import type { ClientMessage, ServerMessage } from '../../src/net/protocol';

export const START = Date.parse('2027-01-01T05:00:00Z');
/** `lost` runs the statement and then loses the reply; otherwise it never runs. */
interface Fault { match: string; lost?: boolean; times: number; skip: number }
interface Peer { socket: Socket; send(raw: string): void; close(): void; serializeAttachment(s: Socket): void; deserializeAttachment(): Socket }
type Sql = Statement & { exec(): { meta: { changes: number } } };
interface Adapter { room: Room; peers: Map<string, Peer>; fetch(r: Request): Promise<Response>; alarm(): Promise<void> }
interface Slot { object?: Adapter; store: Map<string, unknown>; alarm: number | null; sockets: Peer[]; broken?: boolean; failPut?: (data: RoomData) => boolean }

export async function world() {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(START);
  const sqlite = new DatabaseSync(':memory:');
  for (const file of readdirSync('server/migrations').sort()) sqlite.exec(readFileSync(`server/migrations/${file}`, 'utf8'));
  const faults: Fault[] = [];
  const writes: string[] = [];
  function run<T>(sql: string, fn: () => T): T {
    const fault = faults.find(f => sql.includes(f.match) && f.times > 0);
    if (!fault) return fn();
    if (fault.skip > 0) { fault.skip--; return fn(); }
    fault.times--;
    if (fault.lost) fn();
    throw new Error('D1 unavailable');
  }
  const db: Database = {
    prepare(sql) {
      let values: string[] = [];
      const exec = () => run(sql, () => {
        const changes = Number(sqlite.prepare(sql).run(...values).changes);
        if (changes) writes.push(sql);
        return { meta: { changes } };
      });
      const statement: Sql = {
        exec,
        bind(...args) { values = args as string[]; return statement; },
        async first<T>() { await null; return run(sql, () => (sqlite.prepare(sql).get(...values) ?? null) as T | null); },
        async run() { await null; return exec(); },
      };
      return statement;
    },
    // Synchronous inside the transaction, so nothing interleaves, as in D1.
    async batch(statements) {
      await null;
      sqlite.exec('BEGIN');
      try { for (const s of statements) (s as Sql).exec(); sqlite.exec('COMMIT'); }
      catch (error) { sqlite.exec('ROLLBACK'); throw error; }
    },
  };

  const slots = new Map<string, Slot>();
  const slot = (code: string) => {
    let s = slots.get(code);
    if (!s) slots.set(code, s = { store: new Map(), alarm: null, sockets: [] });
    return s;
  };
  // Keep Worker globals out of the browser TypeScript compilation.
  const adapterPath = '../../server/index.ts';
  const { RoomDO } = await import(adapterPath);
  const env: Env = {
    DB: db,
    ROOM_CREATION_LIMITER: { limit: async () => ({ success: true }) },
    ROOMS: { idFromName: code => code, get: code => ({ fetch: async request => {
      const s = slot(code as string);
      if (s.broken) throw new Error('Durable Object broken');
      return (await load(code as string)).fetch(request);
    } }) },
  };
  async function load(code: string): Promise<Adapter> {
    const s = slot(code);
    if (s.object) return s.object;
    let ready: Promise<unknown> | undefined;
    const ctx = {
      blockConcurrencyWhile: (fn: () => Promise<unknown>) => { ready = fn(); },
      getWebSockets: () => s.sockets,
      storage: {
        get: async (key: string) => structuredClone(s.store.get(key)),
        put: async (key: string, value: RoomData) => {
          if (s.failPut?.(value)) { s.failPut = undefined; throw new Error('storage failed'); }
          s.store.set(key, structuredClone(value));
        },
        deleteAll: async () => { s.store.clear(); },
        setAlarm: async (at: number) => { s.alarm = at; },
        deleteAlarm: async () => { s.alarm = null; },
      },
    };
    const object = new RoomDO(ctx, env) as Adapter;
    await ready;
    return s.object = object;
  }
  /** A crash or deploy: memory is gone, storage stays. Hibernated sockets survive unless `drop`. */
  async function restart(code: string, drop = false): Promise<Adapter> {
    const s = slot(code);
    s.object = undefined;
    if (drop) s.sockets = [];
    return load(code);
  }

  const tokens = new Map<string, { token: string; hash: string }>();
  async function user(id: string): Promise<void> {
    const token = id.toLowerCase().padEnd(43, 'x'), hash = await tokenHash(token);
    tokens.set(id, { token, hash });
    sqlite.prepare("INSERT INTO users(id,provider,provider_sub,name,username,username_key,created_at,last_seen_at) VALUES(?,'google',?,?,?,?,0,0)").run(id, id, id, id, id.toLowerCase());
    sqlite.prepare('INSERT INTO sessions VALUES(?,?,0,?)').run(hash, id, START + 10 * 86_400_000);
  }
  const advance = (ms: number) => vi.setSystemTime(Date.now() + ms);
  const room = async (code: string) => (await load(code)).room;
  async function create(code: string, creator?: string): Promise<void> {
    const response = await (await load(code)).fetch(new Request(`https://room/create/${code}`, { method: 'POST', headers: creator ? { 'X-User-Id': creator } : {} }));
    expect(response.status).toBe(201);
  }
  let sockets = 0;
  async function join(code: string, userId: string, extra: Record<string, unknown> = {}) {
    const object = await load(code), s = slot(code);
    const socket: Socket = { id: `socket-${++sockets}`, userId, sessionHash: tokens.get(userId)!.hash };
    const inbox: ServerMessage[] = [];
    let attachment = socket;
    const peer: Peer = { socket, send: raw => inbox.push(JSON.parse(raw)), close: () => { s.sockets = s.sockets.filter(p => p !== peer); },
      serializeAttachment: next => { attachment = structuredClone(next); }, deserializeAttachment: () => attachment };
    s.sockets.push(peer); object.peers.set(socket.id, peer); object.room.connect(socket);
    const send = async (message: ClientMessage) => {
      advance(200);
      const current = (await load(code)).room;
      const live = current.sockets.get(socket.id);
      if (live) await current.message(live, JSON.stringify(message));
    };
    await send({ type: 'hello', name: userId, ...extra });
    return {
      send, socket, inbox,
      errors: () => inbox.flatMap(m => m.type === 'error' ? [m.code] : []),
      seated: () => inbox.some(m => m.type === 'welcome' && m.seat !== null),
    };
  }
  /** Fires the room's alarm, moving the clock to it first. */
  async function tick(code: string): Promise<void> {
    const s = slot(code);
    expect(s.alarm).not.toBeNull();
    vi.setSystemTime(Math.max(Date.now(), s.alarm!));
    await (await load(code)).alarm();
  }
  /** Runs seat dice up to the point where the next alarm starts the match. */
  async function settle(code: string): Promise<void> {
    for (let i = 0; i < 30 && (await room(code)).data!.seatDice?.settledAt == null; i++) await tick(code);
    expect((await room(code)).data!.seatDice!.settledAt).not.toBeNull();
  }
  const phase = async (code: string) => (await room(code)).info().phase;
  const charges = () => sqlite.prepare('SELECT user_id AS user, wib_day AS day, charged_bonus AS bonus FROM daily_matches ORDER BY user_id, wib_day').all().map(r => ({ ...r })) as { user: string; day: string; bonus: number }[];
  const payers = () => charges().map(c => c.user);
  const bonus = (id: string) => Number(sqlite.prepare('SELECT bonus_matches n FROM users WHERE id=?').get(id)!.n);
  const seats = () => sqlite.prepare('SELECT user_id AS user, code FROM account_rooms ORDER BY user_id').all().map(r => ({ ...r }));
  const api = (path: string, method: string, userId: string, body?: unknown) => worker.fetch(new Request(`https://api.maciokyu.com${path}`, {
    method, headers: { Origin: 'http://localhost:5199', Authorization: `Bearer ${tokens.get(userId)!.token}` }, ...(body ? { body: JSON.stringify(body) } : {}),
  }), env);
  return { sqlite, db, env, faults, writes, slot, load, restart, user, create, room, join, tick, settle, advance, phase, charges, payers, bonus, seats, api,
    fail: (match: string, options: Partial<Omit<Fault, 'match'>> = {}) => faults.push({ match, times: 1, skip: 0, ...options }),
    close: () => { vi.useRealTimers(); sqlite.close(); } };
}
export type World = Awaited<ReturnType<typeof world>>;
