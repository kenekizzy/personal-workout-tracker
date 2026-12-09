import { db } from './db';
import type { Exercise, Routine, RoutineTarget } from './types';

export const STARTER_EXERCISES: Omit<Exercise, 'id'>[] = [
  // Chest
  { name: 'Barbell Bench Press', bodyPart: 'Chest', equipment: 'barbell', animationFile: 'bench_press.gif' },
  { name: 'Incline Dumbbell Press', bodyPart: 'Chest', equipment: 'dumbbell', animationFile: 'incline_dumbbell_press.gif' },
  { name: 'Dips', bodyPart: 'Chest', equipment: 'bodyweight', animationFile: 'dips.gif' },
  { name: 'Cable Crossover', bodyPart: 'Chest', equipment: 'cable', animationFile: 'cable_crossover.gif' },
  { name: 'Push-up', bodyPart: 'Chest', equipment: 'bodyweight', animationFile: 'push_up.gif' },
  { name: 'Dumbbell Chest Fly', bodyPart: 'Chest', equipment: 'dumbbell', animationFile: 'dumbbell_fly.gif' },

  // Back
  { name: 'Barbell Deadlift', bodyPart: 'Back', equipment: 'barbell', animationFile: 'deadlift.gif' },
  { name: 'Pull-up', bodyPart: 'Back', equipment: 'bodyweight', animationFile: 'pull_up.gif' },
  { name: 'Barbell Bent-Over Row', bodyPart: 'Back', equipment: 'barbell', animationFile: 'barbell_row.gif' },
  { name: 'Lat Pulldown', bodyPart: 'Back', equipment: 'cable', animationFile: 'lat_pulldown.gif' },
  { name: 'Seated Cable Row', bodyPart: 'Back', equipment: 'cable', animationFile: 'cable_row.gif' },
  { name: 'Face Pull', bodyPart: 'Back', equipment: 'cable', animationFile: 'face_pull.gif' },
  { name: 'Dumbbell Single-Arm Row', bodyPart: 'Back', equipment: 'dumbbell', animationFile: 'dumbbell_row.gif' },

  // Shoulders
  { name: 'Overhead Barbell Press', bodyPart: 'Shoulders', equipment: 'barbell', animationFile: 'overhead_press.gif' },
  { name: 'Dumbbell Lateral Raise', bodyPart: 'Shoulders', equipment: 'dumbbell', animationFile: 'lateral_raise.gif' },
  { name: 'Arnold Press', bodyPart: 'Shoulders', equipment: 'dumbbell', animationFile: 'arnold_press.gif' },
  { name: 'Cable Lateral Raise', bodyPart: 'Shoulders', equipment: 'cable', animationFile: 'cable_lateral_raise.gif' },
  { name: 'Reverse Pec Deck Fly', bodyPart: 'Shoulders', equipment: 'machine', animationFile: 'reverse_fly.gif' },

  // Legs
  { name: 'Barbell Back Squat', bodyPart: 'Legs', equipment: 'barbell', animationFile: 'squat.gif' },
  { name: 'Romanian Deadlift', bodyPart: 'Legs', equipment: 'barbell', animationFile: 'romanian_deadlift.gif' },
  { name: 'Leg Press', bodyPart: 'Legs', equipment: 'machine', animationFile: 'leg_press.gif' },
  { name: 'Bulgarian Split Squat', bodyPart: 'Legs', equipment: 'dumbbell', animationFile: 'split_squat.gif' },
  { name: 'Lying Leg Curl', bodyPart: 'Legs', equipment: 'machine', animationFile: 'leg_curl.gif' },
  { name: 'Leg Extension', bodyPart: 'Legs', equipment: 'machine', animationFile: 'leg_extension.gif' },
  { name: 'Standing Calf Raise', bodyPart: 'Legs', equipment: 'machine', animationFile: 'calf_raise.gif' },

  // Arms - Biceps & Triceps
  { name: 'Barbell Bicep Curl', bodyPart: 'Arms', equipment: 'barbell', animationFile: 'bicep_curl.gif' },
  { name: 'Dumbbell Hammer Curl', bodyPart: 'Arms', equipment: 'dumbbell', animationFile: 'hammer_curl.gif' },
  { name: 'Incline Dumbbell Curl', bodyPart: 'Arms', equipment: 'dumbbell', animationFile: 'incline_curl.gif' },
  { name: 'Tricep Rope Pushdown', bodyPart: 'Arms', equipment: 'cable', animationFile: 'rope_pushdown.gif' },
  { name: 'Skullcrushers', bodyPart: 'Arms', equipment: 'barbell', animationFile: 'skullcrushers.gif' },
  { name: 'Overhead Dumbbell Tricep Extension', bodyPart: 'Arms', equipment: 'dumbbell', animationFile: 'overhead_tricep.gif' },

  // Core
  { name: 'Hanging Leg Raise', bodyPart: 'Core', equipment: 'bodyweight', animationFile: 'leg_raise.gif' },
  { name: 'Cable Woodchopper', bodyPart: 'Core', equipment: 'cable', animationFile: 'woodchopper.gif' },
  { name: 'Plank', bodyPart: 'Core', equipment: 'bodyweight', animationFile: 'plank.gif' },
  { name: 'Ab Wheel Rollout', bodyPart: 'Core', equipment: 'bodyweight', animationFile: 'ab_wheel.gif' },
];

const STARTER_ANIMATION_MAP = new Map(
  STARTER_EXERCISES.filter(e => e.animationFile).map(e => [
    e.name.toLowerCase(),
    e.animationFile!,
  ])
);

export function resolveExerciseAnimation(
  exerciseName?: string,
  animationFile?: string
): string {
  const starterFile = exerciseName
    ? STARTER_ANIMATION_MAP.get(exerciseName.trim().toLowerCase())
    : undefined;

  if (starterFile && (!animationFile || animationFile.endsWith('.svg'))) {
    return starterFile;
  }

  return animationFile || 'generic_exercise.svg';
}

export async function syncStarterAnimations(): Promise<void> {
  const existing = await db.exercises.toArray();
  const updates: Array<{ id: number; animationFile: string }> = [];

  for (const ex of existing) {
    if (!ex.id) continue;
    const expected = STARTER_ANIMATION_MAP.get(ex.name.trim().toLowerCase());
    if (!expected) continue;

    // Upgrade missing or legacy .svg placeholder animations without touching custom files
    if (!ex.animationFile || ex.animationFile.endsWith('.svg')) {
      if (ex.animationFile !== expected) {
        updates.push({ id: ex.id, animationFile: expected });
      }
    }
  }

  if (updates.length > 0) {
    await db.transaction('rw', db.exercises, async () => {
      for (const u of updates) {
        await db.exercises.update(u.id, { animationFile: u.animationFile });
      }
    });
  }
}

let seedPromise: Promise<void> | null = null;

export function ensureSeeded(): Promise<void> {
  if (!seedPromise) {
    seedPromise = seedDatabase().catch(err => {
      seedPromise = null;
      throw err;
    });
  }
  return seedPromise;
}

export async function seedDatabase(force = false): Promise<void> {
  const count = await db.exercises.count();
  if (count > 0 && !force) {
    await syncStarterAnimations();
    return;
  }

  if (force) {
    await db.exercises.clear();
    await db.routines.clear();
    await db.routineTargets.clear();
  }

  // 1. Insert exercises
  const insertedIds: number[] = [];
  for (const ex of STARTER_EXERCISES) {
    const id = await db.exercises.add(ex as Exercise);
    insertedIds.push(Number(id));
  }

  // Find exercise IDs for sample routines
  const bench = await db.exercises.where('name').equals('Barbell Bench Press').first();
  const squat = await db.exercises.where('name').equals('Barbell Back Squat').first();
  const deadlift = await db.exercises.where('name').equals('Barbell Deadlift').first();
  const ohp = await db.exercises.where('name').equals('Overhead Barbell Press').first();
  const row = await db.exercises.where('name').equals('Barbell Bent-Over Row').first();
  const pullup = await db.exercises.where('name').equals('Pull-up').first();
  const lateral = await db.exercises.where('name').equals('Dumbbell Lateral Raise').first();
  const curl = await db.exercises.where('name').equals('Barbell Bicep Curl').first();
  const tricep = await db.exercises.where('name').equals('Tricep Rope Pushdown').first();

  // 2. Create Starter Routines
  // Routine 1: Push Day
  const pushRoutineId = await db.routines.add({
    name: 'Push Day (Chest / Shoulders / Triceps)',
    notes: 'Compound upper-body pushing workout with progressive overload.',
  } as Routine);

  if (bench && ohp && lateral && tricep) {
    const pushTargets: Omit<RoutineTarget, 'id'>[] = [
      { routineId: Number(pushRoutineId), exerciseId: bench.id!, order: 0, targetSets: 4, targetReps: 8, targetWeight: 60 },
      { routineId: Number(pushRoutineId), exerciseId: ohp.id!, order: 1, targetSets: 3, targetReps: 8, targetWeight: 40 },
      { routineId: Number(pushRoutineId), exerciseId: lateral.id!, order: 2, targetSets: 3, targetReps: 12, targetWeight: 10 },
      { routineId: Number(pushRoutineId), exerciseId: tricep.id!, order: 3, targetSets: 3, targetReps: 12, targetWeight: 25 },
    ];
    for (const t of pushTargets) await db.routineTargets.add(t as RoutineTarget);
  }

  // Routine 2: Pull Day
  const pullRoutineId = await db.routines.add({
    name: 'Pull Day (Back & Biceps)',
    notes: 'Heavy back builder focused on lats, mid-back, and biceps.',
  } as Routine);

  if (deadlift && pullup && row && curl) {
    const pullTargets: Omit<RoutineTarget, 'id'>[] = [
      { routineId: Number(pullRoutineId), exerciseId: deadlift.id!, order: 0, targetSets: 3, targetReps: 5, targetWeight: 100 },
      { routineId: Number(pullRoutineId), exerciseId: pullup.id!, order: 1, targetSets: 3, targetReps: 8, targetWeight: 0 },
      { routineId: Number(pullRoutineId), exerciseId: row.id!, order: 2, targetSets: 3, targetReps: 8, targetWeight: 60 },
      { routineId: Number(pullRoutineId), exerciseId: curl.id!, order: 3, targetSets: 3, targetReps: 10, targetWeight: 25 },
    ];
    for (const t of pullTargets) await db.routineTargets.add(t as RoutineTarget);
  }

  // Routine 3: Leg Day
  const legRoutineId = await db.routines.add({
    name: 'Leg Day (Quads / Glutes / Hamstrings)',
    notes: 'High-intensity lower body strength and hypertrophy.',
  } as Routine);

  if (squat) {
    const legTargets: Omit<RoutineTarget, 'id'>[] = [
      { routineId: Number(legRoutineId), exerciseId: squat.id!, order: 0, targetSets: 4, targetReps: 8, targetWeight: 80 },
    ];
    for (const t of legTargets) await db.routineTargets.add(t as RoutineTarget);
  }

  // 3. Set default settings
  await db.settings.put({ key: 'unit', value: 'kg' });
  await db.settings.put({ key: 'restTimerDefaultSeconds', value: 90 });
  await db.settings.put({ key: 'hapticsEnabled', value: true });
  await db.settings.put({ key: 'audioEnabled', value: true });
  await db.settings.put({ key: 'lastBackupAt', value: null });
}
