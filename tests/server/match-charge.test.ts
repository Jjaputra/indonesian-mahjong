import { afterEach, beforeEach, expect, it } from 'vitest';
import { world, type World } from './do-world';

const CODE = 'ABCDEF';
const CHARGE = 'INSERT OR IGNORE INTO daily_matches';
let w: World;
beforeEach(async () => { w = await world(); await w.user('U'); await w.user('V'); });
afterEach(() => w.close());

/** U creates and starts with V; seat dice are settled, so the next alarm charges and starts. */
async function seating() {
  await w.create(CODE, 'U');
  const u = await w.join(CODE, 'U'), v = await w.join(CODE, 'V');
  await u.send({ type: 'start' });
  await w.settle(CODE);
  return { u, v };
}
const start = () => w.tick(CODE);
/** The retry after a failure, run until the room has started or given up. */
async function recover() {
  for (let i = 0; i < 3 && (await w.room(CODE)).data!.seatDice; i++) await w.tick(CODE);
}
/** A start that commits the charge and loses the reply, then loses the DO's memory. */
async function lostReply() {
  w.fail(CHARGE, { lost: true });
  await start();
  await w.restart(CODE);
}

it('charges once when the reply is lost and the same host retries', async () => {
  await seating();
  await lostReply();
  await recover();
  expect(await w.phase(CODE)).toBe('playing');
  expect(w.payers()).toEqual(['U']);
});

it.each([
  ['the charge fails', () => w.fail(CHARGE, { times: 12 })],
  ['the charge reply is lost', () => w.fail(CHARGE, { lost: true, times: 12 })],
])('keeps its own alarm and starts by itself after a long outage when %s', async (_step, arm) => {
  await seating();
  arm();
  // More tries than Cloudflare's six retries of a throwing alarm.
  for (let i = 0; i < 12; i++) {
    await w.tick(CODE);
    expect(w.slot(CODE).alarm).toBe(Date.now() + 5000);
    expect(await w.phase(CODE)).toBe('seating');
  }
  await w.tick(CODE);
  expect(await w.phase(CODE)).toBe('playing');
  expect(w.payers()).toEqual(['U']);
});

it('retries by itself when refunding the old host fails', async () => {
  const { u } = await seating();
  await lostReply();
  await u.send({ type: 'leave' });
  w.fail('DELETE FROM daily_matches', { times: 8 });
  for (let i = 0; i < 8; i++) { await w.tick(CODE); expect(w.slot(CODE).alarm).toBe(Date.now() + 5000); }
  expect(w.payers()).toEqual(['U']);
  await recover();
  expect(await w.phase(CODE)).toBe('playing');
  expect(w.payers()).toEqual(['V']);
});

it('never charges on a note that storage refused', async () => {
  await seating();
  w.slot(CODE).failPut = data => !!data.charge;
  await start();
  expect(w.payers()).toEqual([]);
  expect((await w.room(CODE)).data!.charge).toBeUndefined();
  await recover();
  expect(await w.phase(CODE)).toBe('playing');
  expect(w.payers()).toEqual(['U']);
});

it('moves the charge to the successor when the host changes before the retry', async () => {
  const { u } = await seating();
  await lostReply();
  await u.send({ type: 'leave' });
  await recover();
  expect(await w.phase(CODE)).toBe('playing');
  expect(w.payers()).toEqual(['V']);
});

it.each([
  ['the charge insert never runs', () => w.fail(CHARGE)],
  ['the charge commits and the reply is lost', () => w.fail(CHARGE, { lost: true })],
  ['the session is not saved', () => { w.slot(CODE).failPut = data => !!data.session; }],
  ['the account index is not written after the session is saved', () => w.fail('INSERT INTO account_rooms', { times: 99 })],
])('restart and retry when %s', async (_step, arm) => {
  for (const hostChanges of [false, true]) {
    const { u } = await seating();
    arm();
    await start().catch(() => {});
    w.faults.length = 0;
    await w.restart(CODE);
    const started = !!(await w.room(CODE)).data!.session;
    if (hostChanges) await u.send({ type: 'leave' });
    await recover();
    expect(await w.phase(CODE)).toBe('playing');
    // A saved session means U's match already started, so U keeps paying for it.
    expect(w.payers()).toEqual([hostChanges && !started ? 'V' : 'U']);
    w.close(); w = await world(); await w.user('U'); await w.user('V');
  }
});

it('restores the old host\'s banked bonus match when the charge moves', async () => {
  for (let i = 0; i < 3; i++) w.sqlite.prepare("INSERT INTO daily_matches(user_id,wib_day,match_key) VALUES('U','2027-01-01',?)").run(`earlier-${i}`);
  w.sqlite.exec("UPDATE users SET bonus_matches=1 WHERE id='U'");
  const { u } = await seating();
  await lostReply();
  expect(w.bonus('U')).toBe(0);
  await u.send({ type: 'leave' });
  await recover();
  expect(w.bonus('U')).toBe(1);
  expect(w.charges().filter(c => c.bonus)).toEqual([]);
  expect(w.payers()).toEqual(['U', 'U', 'U', 'V']);
});

it.each([false, true])('charges once across midnight WIB (host changes=%s)', async hostChanges => {
  const { u } = await seating();
  // 23:59:55 WIB on the first attempt, past midnight on the retry.
  w.advance(Date.parse('2027-01-01T16:59:55Z') - Date.now());
  await lostReply();
  w.advance(10_000);
  if (hostChanges) await u.send({ type: 'leave' });
  await recover();
  expect(await w.phase(CODE)).toBe('playing');
  expect(w.charges()).toEqual([hostChanges ? { user: 'V', day: '2027-01-02', bonus: 0 } : { user: 'U', day: '2027-01-01', bonus: 0 }]);
});

it('refunds a charge when the retried start can no longer happen', async () => {
  await w.create(CODE, 'U');
  const u = await w.join(CODE, 'U');
  const v = await w.join(CODE, 'V');
  for (const id of ['X', 'Y']) { await w.user(id); await w.join(CODE, id); }
  await u.send({ type: 'config', config: { ...(await w.room(CODE)).data!.config, fillWithBots: false } });
  await u.send({ type: 'start' });
  await w.settle(CODE);
  await lostReply();
  await v.send({ type: 'leave' });
  await recover();
  expect(await w.phase(CODE)).toBe('lobby');
  expect(w.charges()).toEqual([]);
});

it('charges nobody when the successor is out of matches', async () => {
  w.sqlite.exec("INSERT INTO daily_matches(user_id,wib_day,match_key) VALUES('V','2027-01-01','a'),('V','2027-01-01','b'),('V','2027-01-01','c')");
  const { u } = await seating();
  await lostReply();
  await u.send({ type: 'leave' });
  await recover();
  expect(await w.phase(CODE)).toBe('lobby');
  expect(w.payers()).toEqual(['V', 'V', 'V']);
});

it('refunds when the host\'s session expired before the retry', async () => {
  await seating();
  await lostReply();
  w.sqlite.exec("UPDATE sessions SET expires_at=0 WHERE user_id='U'");
  await recover();
  expect(await w.phase(CODE)).toBe('lobby');
  expect(w.charges()).toEqual([]);
});

it('keeps trying a refund that D1 refused, without holding the table', async () => {
  const { u } = await seating();
  await lostReply();
  w.sqlite.exec("UPDATE sessions SET expires_at=0 WHERE user_id='U'");
  w.fail('DELETE FROM daily_matches', { times: 2 });
  await start();
  expect(await w.phase(CODE)).toBe('lobby');
  expect(w.payers()).toEqual(['U']);
  await w.restart(CODE);
  await u.send({ type: 'ping' });
  for (let i = 0; i < 4 && w.charges().length; i++) await w.tick(CODE);
  expect(w.charges()).toEqual([]);
});

it('refunds a stuck start before the idle room is deleted', async () => {
  await seating();
  w.fail(CHARGE, { lost: true });
  await start();
  w.advance(2 * 86_400_000);
  await (await w.restart(CODE, true)).alarm();
  expect(w.charges()).toEqual([]);
  expect(w.slot(CODE).store.size).toBe(0);
});

it('leaves nothing of a host deleted mid-start and charges the successor once', async () => {
  await seating();
  await lostReply();
  expect((await w.api('/me', 'DELETE', 'U')).status).toBe(200);
  await recover();
  expect(await w.phase(CODE)).toBe('playing');
  expect(w.payers()).toEqual(['V']);
  for (const table of ['users', 'sessions', 'daily_matches', 'account_rooms']) {
    const column = table === 'users' ? 'id' : 'user_id';
    expect(w.sqlite.prepare(`SELECT COUNT(*) n FROM ${table} WHERE ${column}='U'`).get()!.n).toBe(0);
  }
  expect(JSON.stringify(w.slot(CODE).store.get('room'))).not.toContain('"charge"');
});

it('starts a room saved by v1.8.18 whose charge had already committed, charging it once', async () => {
  await seating();
  // v1.8.18 saved no payer: only the dice, the match key and whatever D1 had committed.
  const saved = w.slot(CODE).store.get('room') as { code: string; createdAt: number; matchKey: string };
  w.sqlite.prepare("INSERT INTO daily_matches(user_id,wib_day,match_key) VALUES('U','2027-01-01',?)").run(`${saved.code}:${saved.createdAt}:${saved.matchKey}`);
  expect(saved).not.toHaveProperty('charge');
  await w.restart(CODE);
  await recover();
  expect(await w.phase(CODE)).toBe('playing');
  expect(w.payers()).toEqual(['U']);
});

it('writes one D1 charge row per started match and nothing else at kick-off', async () => {
  await seating();
  w.writes.length = 0;
  await start();
  const rows = w.writes.filter(sql => sql.includes('daily_matches'));
  expect(rows).toHaveLength(1);
  // Seats move on the dice result; nothing about the charge itself adds a write.
  expect(w.writes.filter(sql => !sql.includes('account_rooms'))).toEqual(rows);
});
