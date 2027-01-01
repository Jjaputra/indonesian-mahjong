import { readSettings } from './settings';
import { countMatch, refundMatch, remaining, type User } from './auth';
import { askRoom, reserveSeat } from './reserve-seat';
import { rejectSocket, type Env } from './router';
import { Room, type RoomData, type Socket } from './room';
export { default } from './router';


export class RoomDO implements DurableObject {
  private room!: Room;
  private accountRooms?: { code: string; bucket: number; seats: Map<string, string> };
  private publicRoomsSignature?: string;
  /** Accounts between their reservation and their seat; other rooms must see them as seated here. */
  private joining = new Set<string>();
  private peers = new Map<string, WebSocket>();
  constructor(private ctx: DurableObjectState, env: Env) {
    ctx.blockConcurrencyWhile(async () => {
      const sockets: Socket[] = [];
      for (const ws of ctx.getWebSockets()) {
        const socket = ws.deserializeAttachment() as Socket;
        if (socket) { sockets.push(socket); this.peers.set(socket.id, ws); }
      }
      const settings = await readSettings(env);
      const account = async (socket: Socket | undefined): Promise<User | null> => socket?.sessionHash && env.DB
        ? env.DB.prepare('SELECT u.id,u.username,u.name,u.picture,u.premium FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>?').bind(socket.sessionHash, Date.now()).first<User>() : null;
      this.room = new Room({
        accountUsername: async socket => { const user = await account(socket); return user && user.id === socket.userId ? user.username ?? null : undefined; },
        accountPremium: async socket => { const user = await account(socket); return !!user && user.id === socket.userId && !!user.premium; },
        settings: () => readSettings(env),
        joinAccount: async (userId, code, confirmed, seat) => {
          if (!env.DB) return null;
          this.joining.add(userId);
          try {
            const { held, wrote } = await reserveSeat(env.DB, userId, code, seat, this.seated(userId), confirmed,
              async (otherCode, method) => !!await askRoom(env.ROOMS, otherCode, userId, method));
            if (held) this.joining.delete(userId);
            else if (wrote && this.accountRooms?.code === code) this.accountRooms.seats.set(userId, seat);
            return held;
          } catch (error) {
            // Admit rather than lock out; the next save indexes the seat if no other room holds it.
            console.warn('Seat reservation failed', error);
            return null;
          }
        },
        releaseAccount: async userId => {
          this.joining.delete(userId);
          const code = this.room.data?.code;
          if (!env.DB || !code || this.seated(userId)) return;
          this.accountRooms?.seats.delete(userId);
          try { await env.DB.prepare('DELETE FROM account_rooms WHERE user_id=? AND code=?').bind(userId, code).run(); }
          catch (error) { console.warn('Seat release failed', error); }
        },
        refund: async (userId, key) => { if (env.DB) await refundMatch(env, userId, key); },
        loginRequired: settings.loginRequired,
        authorize: async (socket, key) => {
          const settings = await readSettings(env);
          const user = await account(socket);
          if (!user) return settings.loginRequired || socket?.userId ? 'login_required' : null;
          if (!user.username) return 'username_required';
          if (key) return countMatch(env, user.id, key);
          return await remaining(env.DB!, user, Date.now(), settings.dailyMatchLimit) === 0 ? 'daily_limit' : null;
        }, now: () => Date.now(), token: () => crypto.randomUUID(),
        seed: () => Array.from(crypto.getRandomValues(new Uint32Array(148))), log: message => console.warn(message),
        put: async (data, opts) => {
          await ctx.storage.put('room', data);
          if (env.DB && !opts?.storageOnly) {
            const host = data.host ? data.people[data.host] : null;
            const humans = Object.values(data.people).filter(p => p.seat).length;
            const listed = data.config.public && !data.session && !data.seatDice && humans < 4 && host && !data.hostTransferPending && [...this.room.sockets.values()].some(s => s.token === data.host);
            const publicSignature = listed ? JSON.stringify([host.name, !!host.premium, humans, data.config]) : '';
            if (publicSignature !== this.publicRoomsSignature) {
              if (listed) await env.DB.prepare('INSERT INTO public_rooms (code,host_name,host_premium,humans,config,updated_at) VALUES (?,?,?,?,?,?) ON CONFLICT(code) DO UPDATE SET host_name=excluded.host_name,host_premium=excluded.host_premium,humans=excluded.humans,config=excluded.config,updated_at=excluded.updated_at').bind(data.code, host.name, host.premium ? 1 : 0, humans, JSON.stringify(data.config), data.lastActivity).run();
              else if (this.publicRoomsSignature !== '') await env.DB.prepare('DELETE FROM public_rooms WHERE code=?').bind(data.code).run();
              this.publicRoomsSignature = publicSignature;
            }
            // Reconcile fully on wake and every ten minutes. Between refreshes only write changed accounts.
            const bucket = Math.floor(Date.now() / 600_000);
            const previous = this.accountRooms?.code === data.code && this.accountRooms.bucket === bucket ? this.accountRooms.seats : null;
            const seats = new Map<string, string>();
            if (data.creatorPending && data.creatorUserId) seats.set(data.creatorUserId, 'dong');
            for (const p of Object.values(data.people)) if (p.userId && p.seat) seats.set(p.userId, p.seat);
            const statements = [];
            if (!previous) statements.push(env.DB.prepare('DELETE FROM account_rooms WHERE code=?').bind(data.code));
            else for (const id of previous.keys()) if (!seats.has(id))
              statements.push(env.DB.prepare('DELETE FROM account_rooms WHERE user_id=? AND code=?').bind(id, data.code));
            for (const [id, seat] of seats) if (previous?.get(id) !== seat)
              statements.push(env.DB.prepare('INSERT INTO account_rooms (user_id,code,seat,last_activity) VALUES (?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET seat=excluded.seat,last_activity=excluded.last_activity WHERE account_rooms.code=excluded.code').bind(id, data.code, seat, data.lastActivity));
            if (statements.length) await env.DB.batch(statements);
            this.accountRooms = { code: data.code, bucket, seats };
          }
        },
        deleteAll: async () => {
          this.accountRooms = undefined;
          this.publicRoomsSignature = undefined;
          if (env.DB && this.room.data) await env.DB.prepare('DELETE FROM public_rooms WHERE code=?').bind(this.room.data.code).run();
          if (env.DB && this.room.data) await env.DB.prepare('DELETE FROM account_rooms WHERE code=?').bind(this.room.data.code).run();
          await ctx.storage.deleteAll();
        },
        setAlarm: async at => { if (at === null) await ctx.storage.deleteAlarm(); else await ctx.storage.setAlarm(at); },
        send: (s, m) => this.peers.get(s.id)?.send(JSON.stringify(m)),
        close: (s, reason) => {
          const [code, message] = reason === 'hello_timeout' ? [4000, 'Waktu sambungan habis.']
            : reason === 'replaced' ? [4001, 'Room ini dibuka di tab atau HP lain.']
            : reason === 'reconnected' ? [4003, 'Koneksi diperbarui.']
            : reason === 'login_required' ? [4003, 'Masuk lagi dulu.']
            : [4002, reason === 'kicked' ? 'Kamu dikeluarkan dari room ini.' : 'Room ditutup.'];
          this.peers.get(s.id)?.close(code, message);
          this.peers.delete(s.id);
        },
        attach: s => this.peers.get(s.id)?.serializeAttachment(s),
      }, await ctx.storage.get<RoomData>('room') ?? null, sockets);
      if (sockets.some(s => !s.token) || this.room.data?.session?.state.phase === 'CLAIM_WINDOW') await this.room.armPending();
    });
  }
  private seated(userId: string): boolean {
    const data = this.room.data;
    return !!data && (Object.values(data.people).some(p => p.userId === userId && p.seat) || (!!data.creatorPending && data.creatorUserId === userId));
  }
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/create/') && request.method === 'POST') {
      return new Response(null, { status: await this.room.create(url.pathname.split('/')[2]!, request.headers.get('X-User-Id') ?? undefined) ? 201 : 409 });
    }
    if (url.pathname === '/account') {
      const userId = request.headers.get('X-User-Id');
      if (!userId) return new Response(null, { status: 401 });
      if (request.method === 'DELETE') await this.room.leaveAccount(userId);
      const seated = this.room.data && (this.seated(userId) || this.joining.has(userId));
      return Response.json(seated ? { code: this.room.data!.code, phase: this.room.info().phase } : null);
    }
    if (!this.room.data) return rejectSocket(request, 'room_not_found', 'Room nggak ketemu. Cek lagi kodenya atau minta link baru.');
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return new Response('WebSocket diperlukan.', { status: 426 });
    if (this.peers.size >= 32) return rejectSocket(request, 'room_full', 'Room penuh. Coba lagi nanti.');
    const pair = new WebSocketPair();
    const socket: Socket = { id: crypto.randomUUID(), lastActivity: Date.now(), userId: request.headers.get('X-User-Id') ?? undefined, sessionHash: request.headers.get('X-Session-Hash') ?? undefined };
    this.ctx.acceptWebSocket(pair[1]); pair[1].serializeAttachment(socket);
    this.peers.set(socket.id, pair[1]); this.room.connect(socket);
    await this.room.armPending();
    return new Response(null, { status: 101, webSocket: pair[0], headers: request.headers.get('Sec-WebSocket-Protocol')?.startsWith('maciokyu-auth,') ? { 'Sec-WebSocket-Protocol': 'maciokyu-auth' } : {} });
  }
  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    const saved = ws.deserializeAttachment() as Socket;
    const socket = this.room.sockets.get(saved.id);
    if (socket) await this.room.message(socket, typeof message === 'string' ? message : '');
  }
  async webSocketClose(ws: WebSocket): Promise<void> {
    const socket = ws.deserializeAttachment() as Socket;
    await this.room.disconnect(socket); this.peers.delete(socket.id);
  }
  async webSocketError(ws: WebSocket): Promise<void> { await this.webSocketClose(ws); }
  async alarm(): Promise<void> { await this.room.alarm(); }
}
