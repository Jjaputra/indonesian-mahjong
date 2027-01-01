import { afterEach, beforeEach, expect, it } from 'vitest';
import { world, type World } from './do-world';

const A = 'ABCDEF', B = 'GHJKLM';
let w: World;
beforeEach(async () => { w = await world(); await w.user('U'); await w.user('V'); await w.create(A); await w.create(B); });
afterEach(() => w.close());

/** Which rooms hold a seat for the account, straight from room state. */
async function seatedIn(userId: string, ...codes: string[]) {
  const found = [];
  for (const code of codes) if (Object.values((await w.room(code)).data?.people ?? {}).some(p => p.userId === userId && p.seat)) found.push(code);
  return found;
}

it('lets exactly one of two simultaneous joins win', async () => {
  const [a, b] = await Promise.all([w.join(A, 'U'), w.join(B, 'U')]);
  const winner = a.seated() ? A : B, loser = a.seated() ? b : a;
  expect([a.seated(), b.seated()].filter(Boolean)).toHaveLength(1);
  expect(loser.errors()).toEqual(['current_room']);
  expect(await seatedIn('U', A, B)).toEqual([winner]);
  expect(w.seats()).toEqual([{ user: 'U', code: winner }]);
});

it('keeps one seat when both simultaneous joins confirm a switch', async () => {
  const [a, b] = await Promise.all([w.join(A, 'U'), w.join(B, 'U')]);
  const loser = a.seated() ? b : a, code = a.seated() ? B : A;
  await loser.send({ type: 'hello', name: 'U', switchRoom: true });
  expect(await seatedIn('U', A, B)).toEqual([code]);
  expect(w.seats()).toEqual([{ user: 'U', code }]);
});

it('keeps one seat when two spectators sit at the same moment', async () => {
  const hosts = [];
  for (const [code, host] of [[A, 'H1'], [B, 'H2']] as const) { await w.user(host); hosts.push(await w.join(code, host)); }
  // U watches both rooms, holding no seat and no reservation.
  const u = [];
  for (const code of [A, B]) { const s = await w.join(code, 'U'); await s.send({ type: 'stand' }); u.push(s); }
  expect(w.seats().filter(s => s.user === 'U')).toEqual([]);
  await Promise.all(u.map(s => s.send({ type: 'sit', seat: 'xi' })));
  expect(await seatedIn('U', A, B)).toHaveLength(1);
  expect(w.seats().filter(s => s.user === 'U')).toEqual([{ user: 'U', code: (await seatedIn('U', A, B))[0] }]);
});

it('switches between rooms only when confirmed', async () => {
  await w.join(A, 'U');
  const b = await w.join(B, 'U');
  expect(b.errors()).toEqual(['current_room']);
  await b.send({ type: 'hello', name: 'U', switchRoom: true });
  expect(await seatedIn('U', A, B)).toEqual([B]);
  expect(w.seats()).toEqual([{ user: 'U', code: B }]);
});

it('does not lock the account out after a room crashes mid-admission', async () => {
  w.slot(A).failPut = () => true;
  await expect(w.join(A, 'U')).rejects.toThrow('storage failed');
  await w.restart(A, true);
  const b = await w.join(B, 'U');
  expect(b.seated()).toBe(true);
  expect(w.seats()).toEqual([{ user: 'U', code: B }]);
});

it('does not lock the account out of a room that closed and left its row behind', async () => {
  await w.join(A, 'U');
  w.slot(A).store.clear();
  await w.restart(A, true);
  expect((await w.join(B, 'U')).seated()).toBe(true);
  expect(w.seats()).toEqual([{ user: 'U', code: B }]);
});

it('does not lock the account out when its old room is broken', async () => {
  await w.join(A, 'U');
  w.slot(A).broken = true;
  const me = await w.api('/me', 'GET', 'U');
  expect(me.status).toBe(200);
  expect(((await me.json()) as { currentRoom: unknown }).currentRoom).toBeNull();
  expect((await w.join(B, 'U')).seated()).toBe(true);
  expect(w.seats()).toEqual([{ user: 'U', code: B }]);
});

it('releases the reservation when admission fails', async () => {
  // The hello reads the account for its username, then again for Premium, after the reservation.
  w.fail('u.picture,u.premium FROM sessions', { skip: 1 });
  await expect(w.join(A, 'U')).rejects.toThrow('D1 unavailable');
  expect(w.seats()).toEqual([]);
  expect(await seatedIn('U', A)).toEqual([]);
  expect((await w.join(B, 'U')).seated()).toBe(true);
});

it('admits the player when the reservation itself cannot be read', async () => {
  w.fail('FROM account_rooms WHERE user_id', { times: 1 });
  expect((await w.join(A, 'U')).seated()).toBe(true);
  expect(w.seats()).toEqual([{ user: 'U', code: A }]);
});

it('never lets a background index refresh take another room\'s row', async () => {
  const a = await w.join(A, 'U');
  // The state v1.8.18 could leave behind: two seats, the index on the second.
  w.sqlite.prepare('UPDATE account_rooms SET code=? WHERE user_id=?').run(B, 'U');
  w.advance(11 * 60_000);
  await a.send({ type: 'config', config: { ...(await w.room(A)).data!.config, minHuTay: 5 } });
  expect(w.seats()).toEqual([{ user: 'U', code: B }]);
});

it('loads a row written by v1.8.18 and rejoins the same room without a D1 write', async () => {
  const a = await w.join(A, 'U');
  await w.restart(A, true);
  w.writes.length = 0;
  const back = await w.join(A, 'U');
  expect(back.seated()).toBe(true);
  // One wake-up reconcile of the room index, as before; the reservation itself writes nothing.
  expect(w.writes.filter(sql => sql.includes('account_rooms'))).toHaveLength(2);
  expect(a.seated()).toBe(true);
});

it('spends one account_rooms write on a new join, as before', async () => {
  await w.join(A, 'V');
  w.writes.length = 0;
  await w.join(A, 'U');
  expect(w.writes.filter(sql => sql.includes('account_rooms'))).toHaveLength(1);
});

it('moves the reservation to the new room when creating one replaces the old', async () => {
  await w.join(A, 'U');
  const response = await w.api('/rooms', 'POST', 'U', { replace: true });
  expect(response.status).toBe(201);
  const { code } = await response.json() as { code: string };
  expect(w.seats()).toEqual([{ user: 'U', code }]);
  expect((await w.join(B, 'U')).errors()).toEqual(['current_room']);
  expect((await w.join(code, 'U')).seated()).toBe(true);
});

it('keeps one seat when another device rejoins the old room while a new one replaces it', async () => {
  await w.join(A, 'U');
  const prepare = w.db.prepare.bind(w.db);
  let rejoined = false;
  w.db.prepare = sql => {
    const statement = prepare(sql);
    if (!sql.includes('DO UPDATE SET code=')) return statement;
    const run = statement.run.bind(statement);
    // The second device's hello lands between leaving A and moving the reservation.
    statement.run = async () => { rejoined = (await w.join(A, 'U')).seated(); return run(); };
    return statement;
  };
  const response = await w.api('/rooms', 'POST', 'U', { replace: true });
  const { code } = await response.json() as { code: string };
  expect(rejoined).toBe(true);
  expect(w.seats()).toEqual([{ user: 'U', code: A }]);
  expect((await w.join(code, 'U')).errors()).toEqual(['current_room']);
  // A confirmed switch still gets in, so the new room isn't lost.
  expect((await w.join(code, 'U', { switchRoom: true })).seated()).toBe(true);
  expect(await seatedIn('U', A, code)).toEqual([code]);
});

it('gives one seat when two devices create rooms at once', async () => {
  const codes = await Promise.all([0, 1].map(async () => (await (await w.api('/rooms', 'POST', 'U', {})).json() as { code: string }).code));
  const devices = await Promise.all(codes.map(code => w.join(code, 'U')));
  expect(devices.filter(d => d.seated())).toHaveLength(1);
  expect(await seatedIn('U', ...codes)).toHaveLength(1);
});

it('deletes the reservation with the account', async () => {
  await w.join(A, 'U');
  expect((await w.api('/me', 'DELETE', 'U')).status).toBe(200);
  expect(w.seats()).toEqual([]);
  expect(await seatedIn('U', A)).toEqual([]);
});

it('asks a room again before counting it as gone, so a reset does not free the seat', async () => {
  await w.join(A, 'U');
  const object = await w.load(A), fetch = object.fetch.bind(object);
  let resets = 1;
  object.fetch = request => resets-- > 0 ? Promise.reject(new Error('Durable Object reset')) : fetch(request);
  expect((await w.join(B, 'U')).errors()).toEqual(['current_room']);
  expect(w.seats()).toEqual([{ user: 'U', code: A }]);
});
