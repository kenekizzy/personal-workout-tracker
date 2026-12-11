import { db } from '../db';
import type { Session, SessionExercise, SetRow, Exercise } from '../types';

export interface HydratedSessionExercise extends SessionExercise {
  exercise?: Exercise;
  sets: SetRow[];
}

export const SESSION_CHANGED_EVENT = 'workout-session-changed';

function notifySessionChanged(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(SESSION_CHANGED_EVENT));
  }
}

export async function getAllSessions(): Promise<Session[]> {
  return await db.sessions.orderBy('date').reverse().toArray();
}

export async function getSessionById(id: number): Promise<Session | undefined> {
  return await db.sessions.get(id);
}

export async function getActiveSessions(): Promise<Session[]> {
  const unfinished = await db.sessions
    .filter(s => s.finished !== true)
    .sortBy('date');
  return unfinished.reverse();
}

export async function getActiveSession(): Promise<Session | undefined> {
  // Most recent unfinished session
  const unfinished = await getActiveSessions();
  return unfinished[0];
}

export async function createEmptySession(): Promise<Session> {
  const session: Session = {
    date: new Date().toISOString(),
    finished: false,
  };
  const id = await db.sessions.add(session);
  notifySessionChanged();
  return { ...session, id: Number(id) };
}

export async function createSessionFromRoutine(routineId: number): Promise<Session> {
  const routine = await db.routines.get(routineId);
  const targets = await db.routineTargets
    .where('routineId')
    .equals(routineId)
    .sortBy('order');

  const session: Session = {
    date: new Date().toISOString(),
    routineId,
    notes: routine ? `Started from ${routine.name}` : undefined,
    finished: false,
  };

  const sessionId = Number(await db.sessions.add(session));

  for (const t of targets) {
    const sessionExerciseId = Number(
      await db.sessionExercises.add({
        sessionId,
        exerciseId: t.exerciseId,
        order: t.order,
        finished: false,
      })
    );

    for (let setIdx = 1; setIdx <= t.targetSets; setIdx++) {
      await db.sets.add({
        sessionExerciseId,
        exerciseId: t.exerciseId,
        setNumber: setIdx,
        targetReps: t.targetReps,
        targetWeight: t.targetWeight,
        actualReps: t.targetReps,
        actualWeight: t.targetWeight,
        completed: false,
        isWarmup: false,
      });
    }
  }

  notifySessionChanged();
  return { ...session, id: sessionId };
}

export async function finishSession(id: number, notes?: string): Promise<void> {
  const session = await db.sessions.get(id);
  if (!session) return;
  const startTime = new Date(session.date).getTime();
  const now = Date.now();
  const rawDuration = Number.isFinite(startTime) ? Math.floor((now - startTime) / 1000) : 0;
  const durationSeconds = Math.max(0, rawDuration);

  await db.sessions.update(id, {
    finished: true,
    durationSeconds,
    notes: notes !== undefined ? notes : session.notes,
  });
  notifySessionChanged();
}

export async function deleteSession(id: number): Promise<void> {
  await db.transaction('rw', [db.sessions, db.sessionExercises, db.sets, db.prs], async () => {
    const sessionExercises = await db.sessionExercises.where('sessionId').equals(id).toArray();
    const deletedSetIds = new Set<number>();

    for (const se of sessionExercises) {
      if (se.id) {
        const sets = await db.sets.where('sessionExerciseId').equals(se.id).toArray();
        for (const s of sets) {
          if (s.id) deletedSetIds.add(s.id);
        }
        await db.sets.where('sessionExerciseId').equals(se.id).delete();
      }
    }

    if (deletedSetIds.size > 0) {
      await db.prs.filter(pr => deletedSetIds.has(pr.setId)).delete();
    }

    await db.sessionExercises.where('sessionId').equals(id).delete();
    await db.sessions.delete(id);
  });
  notifySessionChanged();
}

export async function addExerciseToSession(sessionId: number, exerciseId: number): Promise<number> {
  const existing = await db.sessionExercises.where('sessionId').equals(sessionId).toArray();
  const nextOrder = existing.length > 0 ? Math.max(...existing.map(e => e.order)) + 1 : 0;

  // Check last completed set for default target reps/weight
  const lastSets = await db.sets
    .where('exerciseId')
    .equals(exerciseId)
    .filter(s => s.completed && !s.isWarmup)
    .sortBy('completedAt');

  const latest = lastSets[lastSets.length - 1];
  const defaultWeight = latest ? latest.actualWeight : 20;
  const defaultReps = latest ? latest.actualReps : 10;

  const sessionExerciseId = Number(
    await db.sessionExercises.add({
      sessionId,
      exerciseId,
      order: nextOrder,
      finished: false,
    })
  );

  // Add 3 default sets
  for (let s = 1; s <= 3; s++) {
    await db.sets.add({
      sessionExerciseId,
      exerciseId,
      setNumber: s,
      targetReps: defaultReps,
      targetWeight: defaultWeight,
      actualReps: defaultReps,
      actualWeight: defaultWeight,
      completed: false,
      isWarmup: false,
    });
  }

  return sessionExerciseId;
}

export async function finishSessionExercise(
  sessionExerciseId: number,
  achieved: boolean
): Promise<void> {
  await db.sessionExercises.update(sessionExerciseId, {
    achieved,
    finished: true,
  });
}

export async function removeExerciseFromSession(sessionExerciseId: number): Promise<void> {
  await db.transaction('rw', [db.sessionExercises, db.sets, db.prs], async () => {
    const sets = await db.sets.where('sessionExerciseId').equals(sessionExerciseId).toArray();
    const deletedSetIds = new Set<number>(sets.map(s => s.id).filter((id): id is number => id !== undefined));

    if (deletedSetIds.size > 0) {
      await db.prs.filter(pr => deletedSetIds.has(pr.setId)).delete();
    }

    await db.sets.where('sessionExerciseId').equals(sessionExerciseId).delete();
    await db.sessionExercises.delete(sessionExerciseId);
  });
}

export async function getHydratedSession(sessionId: number): Promise<{
  session: Session;
  exercises: HydratedSessionExercise[];
} | null> {
  const session = await db.sessions.get(sessionId);
  if (!session) return null;

  const sExercises = await db.sessionExercises
    .where('sessionId')
    .equals(sessionId)
    .sortBy('order');

  const hydratedExercises: HydratedSessionExercise[] = [];

  for (const se of sExercises) {
    const exercise = await db.exercises.get(se.exerciseId);
    const sets = se.id
      ? await db.sets.where('sessionExerciseId').equals(se.id).sortBy('setNumber')
      : [];

    hydratedExercises.push({
      ...se,
      exercise,
      sets,
    });
  }

  return { session, exercises: hydratedExercises };
}
