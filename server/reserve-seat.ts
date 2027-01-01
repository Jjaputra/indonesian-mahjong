import type { Database } from './auth';

export interface RoomNamespace {
  idFromName(name: string): unknown;
  get(id: unknown): { fetch(request: Request): Promise<Response> };
}
/**
 * The account's seat in a room, after removing it for DELETE. null: no seat there. undefined: the room failed twice
 * (one retry covers a Durable Object reset), so nothing is known and a broken room must not lock its players out.
 */
export async function askRoom(rooms: RoomNamespace, code: string, userId: string, method: 'GET' | 'DELETE' = 'GET'): Promise<{ code: string; phase: string } | null | undefined> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await rooms.get(rooms.idFromName(code)).fetch(new Request('https://room/account', { method, headers: { 'X-User-Id': userId } }));
      if (response.ok) return await response.json() as { code: string; phase: string } | null;
    } catch (error) { console.warn(`Room ${code} didn't answer`, error); }
  }
  return undefined;
}

/** Asks another room about an account's seat there, or (DELETE) takes it away. False: no seat, or the room can't answer. */
export type OtherRoom = (code: string, method: 'GET' | 'DELETE') => Promise<boolean>;

/**
 * The account_rooms row (one per account) is the account's one seat. Claims it for room `code` before admission:
 * an insert, or a compare-and-swap away from a room that no longer seats the account.
 * `held` names the room that keeps the seat (null: this room has it); `wrote` says the row now carries `seat`.
 */
export async function reserveSeat(db: Database, userId: string, code: string, seat: string, seated: boolean, confirmed: boolean, other: OtherRoom): Promise<{ held: string | null; wrote: boolean }> {
  let held = code;
  // Every retry means someone else moved the row between our read and write.
  for (let attempt = 0; attempt < 4; attempt++) {
    const row = await db.prepare('SELECT code,last_activity AS at FROM account_rooms WHERE user_id=?').bind(userId).first<{ code: string; at: number }>();
    if (!row) {
      if ((await db.prepare('INSERT OR IGNORE INTO account_rooms (user_id,code,seat,last_activity) VALUES (?,?,?,?)').bind(userId, code, seat, Date.now()).run()).meta.changes) return { held: null, wrote: true };
      continue;
    }
    held = row.code;
    if (row.code === code) {
      if (seated) return { held: null, wrote: false };
    } else if (await other(row.code, 'GET')) {
      if (!confirmed) break;
      await other(row.code, 'DELETE');
      continue;
    }
    // A leftover row. Moving last_activity forward makes anyone who read the old value lose.
    const moved = await db.prepare('UPDATE account_rooms SET code=?,seat=?,last_activity=MAX(?,last_activity+1) WHERE user_id=? AND code=? AND last_activity=?').bind(code, seat, Date.now(), userId, row.code, row.at).run();
    if (moved.meta.changes) return { held: null, wrote: true };
  }
  return { held, wrote: false };
}
