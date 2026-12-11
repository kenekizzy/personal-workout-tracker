import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import { db } from '../src/lib/db';
import {
  createEmptySession,
  getActiveSession,
  getActiveSessions,
  finishSession,
  deleteSession,
  addExerciseToSession,
} from '../src/lib/data/sessions';

describe('Session Lifecycle (Active / Finish / Discard)', () => {
  beforeEach(async () => {
    await db.sessions.clear();
    await db.sessionExercises.clear();
    await db.sets.clear();
    await db.prs.clear();
    await db.exercises.clear();
  });

  it('returns the most recent unfinished session as the active session', async () => {
    const olderId = Number(
      await db.sessions.add({
        date: '2026-12-01T10:00:00.000Z',
        notes: 'Older Session',
        finished: false,
      })
    );
    const newerId = Number(
      await db.sessions.add({
        date: '2026-12-10T10:00:00.000Z',
        notes: 'Newer Session',
        finished: false,
      })
    );

    const active = await getActiveSession();
    expect(active?.id).toBe(newerId);

    const allActive = await getActiveSessions();
    expect(allActive.map(s => s.id)).toEqual([newerId, olderId]);
  });

  it('marks an active session finished and clears it from active sessions', async () => {
    const session = await createEmptySession();
    expect((await getActiveSession())?.id).toBe(session.id);

    await finishSession(session.id!);

    const updated = await db.sessions.get(session.id!);
    expect(updated?.finished).toBe(true);
    expect(updated?.durationSeconds).toBeGreaterThanOrEqual(0);
    expect(await getActiveSession()).toBeUndefined();
  });

  it('discards a session along with its exercises, sets, and PRs', async () => {
    const exId = Number(
      await db.exercises.add({
        name: 'Barbell Bench Press',
        bodyPart: 'Chest',
        equipment: 'barbell',
      })
    );

    const session = await createEmptySession();
    const seId = await addExerciseToSession(session.id!, exId);
    const sets = await db.sets.where('sessionExerciseId').equals(seId).toArray();
    expect(sets.length).toBeGreaterThan(0);

    await db.prs.add({
      exerciseId: exId,
      type: 'weight',
      value: 100,
      weight: 100,
      reps: 5,
      setId: sets[0].id!,
      date: Date.now(),
    });

    await deleteSession(session.id!);

    expect(await db.sessions.get(session.id!)).toBeUndefined();
    expect(await db.sessionExercises.where('sessionId').equals(session.id!).count()).toBe(0);
    expect(await db.sets.where('sessionExerciseId').equals(seId).count()).toBe(0);
    expect(await db.prs.count()).toBe(0);
    expect(await getActiveSession()).toBeUndefined();
  });
});
