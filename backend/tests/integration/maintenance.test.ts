import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Row } from '../../src/db/pool.js';
import { runMaintenance } from '../../src/workers/maintenance.js';
import { api, createUsers, eventSeats, sessionFor, startTestApp, type TestContext } from './helpers.js';

let ctx: TestContext;
beforeAll(async () => {
  ctx = await startTestApp();
});
afterAll(() => ctx.close());

describe('maintenance', () => {
  it('releases lapsed holds and is skipped while another instance holds the lock', async () => {
    const { eventId, seatIds } = await eventSeats(ctx.db, 'Indie Jam: Bombay Basement Sessions');
    const [id] = await createUsers(ctx.db, 1, 'mnt');
    await api(ctx.url, '/holds', {
      headers: sessionFor(ctx.env, { id: id as number }),
      body: { eventId, seatIds: [seatIds[0]] },
    });
    await ctx.db.query(
      "UPDATE event_seats SET held_until = NOW(6) - INTERVAL 1 SECOND WHERE event_id = ? AND status = 'HELD'",
      [eventId],
    );
    await ctx.db.query(
      "UPDATE seat_holds SET expires_at = NOW(6) - INTERVAL 1 SECOND WHERE event_id = ? AND status = 'ACTIVE'",
      [eventId],
    );

    const other = await ctx.db.getConnection();
    await other.query("SELECT GET_LOCK('houseful_maintenance', 0)");
    expect(await runMaintenance(ctx.db)).toEqual({ seatsReleased: 0, holdsClosed: 0 });
    await other.query("SELECT RELEASE_LOCK('houseful_maintenance')");
    other.release();

    const result = await runMaintenance(ctx.db);
    expect(result.seatsReleased).toBeGreaterThanOrEqual(1);
    const [[seat]] = await ctx.db.query<Row[]>(
      'SELECT status FROM event_seats WHERE event_id = ? AND seat_id = ?',
      [eventId, seatIds[0]],
    );
    expect(seat?.status).toBe('AVAILABLE');
  });
});
