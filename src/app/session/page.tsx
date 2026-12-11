'use client';

import { Suspense, useEffect, useState, useCallback } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  ArrowLeft,
  Plus,
  CheckCircle2,
  XCircle,
  Timer,
  Award,
  Trash2,
  ExternalLink,
  Check,
  X,
  Search,
  Download,
  Copy,
  FileDown,
  BookmarkPlus,
  PlayCircle,
  Square,
} from 'lucide-react';
import {
  getHydratedSession,
  finishSession,
  deleteSession,
  addExerciseToSession,
  finishSessionExercise,
  removeExerciseFromSession,
  type HydratedSessionExercise,
} from '../../lib/data/sessions';
import {
  addSet,
  updateSet,
  toggleCompleteSet,
  deleteSet,
  getLastTimeSets,
} from '../../lib/data/sets';
import {
  createRoutineFromSession,
  exportRoutineToJson,
  formatRoutineAsText,
  getRoutineById,
} from '../../lib/data/routines';
import { getAllExercises } from '../../lib/data/exercises';
import { getSetting } from '../../lib/data/settings';
import { formatWeight, type WeightUnit } from '../../lib/units';
import { SetRow } from '../../components/SetRow';
import { RestTimer } from '../../components/RestTimer';
import { PRBadge } from '../../components/PRBadge';
import { AchievedSummary } from '../../components/AchievedSummary';
import { WakeLockManager } from '../../components/WakeLockManager';
import { ExerciseAnimation } from '../../components/ExerciseAnimation';
import type { Session, SetRow as SetRowType, Exercise } from '../../lib/types';
import type { NewPR } from '../../lib/pr';

function SessionLoggerContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const idParam = searchParams.get('id');
  const sessionId = idParam ? parseInt(idParam, 10) : null;

  const [session, setSession] = useState<Session | null>(null);
  const [exercises, setExercises] = useState<HydratedSessionExercise[]>([]);
  const [lastTimeMap, setLastTimeMap] = useState<Record<number, SetRowType[]>>({});
  const [unit, setUnit] = useState<WeightUnit>('kg');
  const [loading, setLoading] = useState(true);

  // Rest Timer state
  const [showRestTimer, setShowRestTimer] = useState(false);
  const [restDuration, setRestDuration] = useState(90);

  // PR Celebration state
  const [activePRs, setActivePRs] = useState<{ prs: NewPR[]; exerciseName: string } | null>(null);

  // Achieved Summary modal state
  const [finishingExercise, setFinishingExercise] = useState<HydratedSessionExercise | null>(null);

  // Add Exercise Modal state
  const [showAddExerciseModal, setShowAddExerciseModal] = useState(false);
  const [allAvailableExercises, setAllAvailableExercises] = useState<Exercise[]>([]);
  const [exerciseSearchQuery, setExerciseSearchQuery] = useState('');

  // Export Routine modal state
  const [showExportModal, setShowExportModal] = useState(false);
  const [routineTemplateName, setRoutineTemplateName] = useState('');

  // In-app Stop / End Workout modal & Remove Exercise confirm (avoids mobile PWA confirm() issues)
  const [showEndModal, setShowEndModal] = useState(false);
  const [pendingRemoveExercise, setPendingRemoveExercise] = useState<{ id: number; name: string } | null>(null);
  const [isEndingSession, setIsEndingSession] = useState(false);

  // Toast feedback state
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Workout duration stopwatch
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  // Toggled exercise animation previews in active workout
  const [expandedAnimations, setExpandedAnimations] = useState<Record<number, boolean>>({});

  const toggleAnimation = (sessionExerciseId: number) => {
    setExpandedAnimations(prev => ({
      ...prev,
      [sessionExerciseId]: !prev[sessionExerciseId],
    }));
  };

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage(prev => (prev === msg ? null : prev));
    }, 3000);
  };

  const reloadSession = useCallback(async () => {
    if (!sessionId) return;
    try {
      const hydrated = await getHydratedSession(sessionId);
      if (!hydrated) {
        setSession(null);
        return;
      }
      setSession(hydrated.session);
      setExercises(hydrated.exercises);
      if (!routineTemplateName) {
        setRoutineTemplateName(hydrated.session.notes || 'My Workout Routine');
      }

      // Load "last time" sets for all exercises in this session
      const ltMap: Record<number, SetRowType[]> = {};
      for (const se of hydrated.exercises) {
        if (se.id && se.exerciseId) {
          const past = await getLastTimeSets(se.exerciseId, se.id);
          ltMap[se.exerciseId] = past;
        }
      }
      setLastTimeMap(ltMap);
    } catch (err) {
      console.error('Error loading session:', err);
    }
  }, [sessionId, routineTemplateName]);

  useEffect(() => {
    if (!sessionId) return;

    async function init() {
      await reloadSession();
      const userUnit = await getSetting<WeightUnit>('unit', 'kg');
      const defRest = await getSetting<number>('restTimerDefaultSeconds', 90);
      setUnit(userUnit);
      setRestDuration(defRest);
      const exList = await getAllExercises();
      setAllAvailableExercises(exList);
      setLoading(false);
    }

    init();
  }, [sessionId, reloadSession]);

  // Duration clock
  useEffect(() => {
    if (!session?.date) return;
    const startMs = new Date(session.date).getTime();

    const interval = setInterval(() => {
      setElapsedSeconds(Math.max(0, Math.floor((Date.now() - startMs) / 1000)));
    }, 1000);

    return () => clearInterval(interval);
  }, [session?.date]);

  // Handlers for SetRow actions
  const handleToggleComplete = async (
    set: SetRowType,
    actualReps: number,
    actualWeight: number,
    exerciseName: string
  ) => {
    if (!set.id) return;
    const res = await toggleCompleteSet(set.id, actualReps, actualWeight);

    if (res.set.completed) {
      // Start rest timer
      setShowRestTimer(true);

      // Check if PR was broken
      if (res.newPRs.length > 0) {
        setActivePRs({ prs: res.newPRs, exerciseName });
      }
    }

    await reloadSession();
  };

  const handleUpdateSet = async (setId: number, patch: Partial<SetRowType>) => {
    await updateSet(setId, patch);
    await reloadSession();
  };

  const handleAddSet = async (sessionExerciseId: number, exerciseId: number) => {
    await addSet(sessionExerciseId, exerciseId);
    await reloadSession();
  };

  const handleDeleteSet = async (setId: number) => {
    await deleteSet(setId);
    await reloadSession();
  };

  // Finish Exercise flow
  const handleTriggerFinishExercise = (se: HydratedSessionExercise) => {
    setFinishingExercise(se);
  };

  const handleConfirmAchieved = async (achieved: boolean) => {
    if (!finishingExercise?.id) return;
    await finishSessionExercise(finishingExercise.id, achieved);
    setFinishingExercise(null);
    await reloadSession();
  };

  // Add exercise to session
  const handleSelectExercise = async (exerciseId: number) => {
    if (!sessionId) return;
    await addExerciseToSession(sessionId, exerciseId);
    setShowAddExerciseModal(false);
    setExerciseSearchQuery('');
    await reloadSession();
  };

  const handleRemoveExercise = (sessionExerciseId: number, exerciseName: string) => {
    setPendingRemoveExercise({ id: sessionExerciseId, name: exerciseName });
  };

  const confirmRemoveExercise = async () => {
    if (!pendingRemoveExercise) return;
    await removeExerciseFromSession(pendingRemoveExercise.id);
    setPendingRemoveExercise(null);
    await reloadSession();
  };

  // Finish entire workout
  const handleFinishWorkout = async () => {
    if (!sessionId || isEndingSession) return;
    setIsEndingSession(true);
    try {
      await finishSession(sessionId);
      setShowEndModal(false);
      router.push('/history');
    } catch (err) {
      console.error('Error finishing workout:', err);
      showToast('Could not finish workout. Please try again.');
      setIsEndingSession(false);
    }
  };

  const handleDiscardWorkout = async () => {
    if (!sessionId || isEndingSession) return;
    setIsEndingSession(true);
    try {
      await deleteSession(sessionId);
      setShowEndModal(false);
      router.push('/');
    } catch (err) {
      console.error('Error discarding workout:', err);
      showToast('Could not discard workout. Please try again.');
      setIsEndingSession(false);
    }
  };

  // Export current session as routine
  const handleSaveAsRoutineTemplate = async () => {
    if (!sessionId) return;
    try {
      const routineId = await createRoutineFromSession(
        sessionId,
        routineTemplateName.trim() || undefined
      );
      showToast('Saved workout as a routine template!');
      setShowExportModal(false);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to save routine.';
      alert(msg);
    }
  };

  const handleDownloadRoutineJson = async () => {
    if (!sessionId) return;
    try {
      const routineId = await createRoutineFromSession(
        sessionId,
        routineTemplateName.trim() || undefined
      );
      const routine = await getRoutineById(routineId);
      if (routine) {
        exportRoutineToJson(routine);
        showToast('Downloaded routine JSON!');
      }
      setShowExportModal(false);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to export routine.';
      alert(msg);
    }
  };

  const handleCopyRoutineSummary = async () => {
    if (!sessionId) return;
    try {
      const routineId = await createRoutineFromSession(
        sessionId,
        routineTemplateName.trim() || undefined
      );
      const routine = await getRoutineById(routineId);
      if (routine && typeof navigator !== 'undefined' && navigator.clipboard) {
        const text = formatRoutineAsText(routine, unit);
        await navigator.clipboard.writeText(text);
        showToast('Workout routine plan copied to clipboard!');
      }
      setShowExportModal(false);
    } catch {
      showToast('Could not copy routine text.');
    }
  };

  const formatTimer = (sec: number) => {
    const mins = Math.floor(sec / 60);
    const s = sec % 60;
    return `${mins}:${s.toString().padStart(2, '0')}`;
  };

  if (!sessionId || (!session && !loading)) {
    return (
      <div className="text-center py-12">
        <p className="text-sm text-zinc-400">Workout session not found.</p>
        <Link href="/" className="mt-4 inline-block text-xs font-bold text-emerald-400">
          Back to Home
        </Link>
      </div>
    );
  }

  const filteredExercisesToAdd = allAvailableExercises.filter(ex => {
    const q = exerciseSearchQuery.toLowerCase().trim();
    return !q || ex.name.toLowerCase().includes(q) || ex.bodyPart.toLowerCase().includes(q);
  });

  return (
    <div className="space-y-5 animate-in fade-in duration-300 pb-16">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed top-5 left-1/2 -translate-x-1/2 z-50 bg-emerald-500 text-zinc-950 font-black text-xs px-4 py-2.5 rounded-full shadow-2xl flex items-center gap-2 animate-in fade-in slide-in-from-top-4 duration-200">
          <Check className="w-4 h-4 stroke-[3]" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Top Session Bar */}
      <div className="flex items-center justify-between pt-2">
        <Link
          href="/"
          className="p-2 text-zinc-400 hover:text-white rounded-xl bg-zinc-900 border border-zinc-800"
          title="Return to Home (workout stays active)"
        >
          <ArrowLeft className="w-5 h-5" />
        </Link>

        {/* Stopwatch & Wake Lock */}
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 px-3 py-1 bg-zinc-900 border border-zinc-800 rounded-full font-mono text-xs font-bold text-emerald-400">
            <Timer className="w-3.5 h-3.5" />
            <span>{formatTimer(elapsedSeconds)}</span>
          </div>
          <WakeLockManager enabled={true} />
        </div>

        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setShowExportModal(true)}
            className="p-2 text-zinc-400 hover:text-emerald-400 rounded-xl bg-zinc-900 border border-zinc-800 transition-colors"
            title="Export routine from this workout"
          >
            <Download className="w-5 h-5" />
          </button>
          <button
            onClick={() => setShowEndModal(true)}
            className="px-2.5 py-2 text-rose-400 hover:text-rose-300 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 transition-colors flex items-center gap-1.5 text-xs font-black"
            title="Stop or finish workout"
          >
            <Square className="w-3.5 h-3.5 fill-current" />
            <span>Stop</span>
          </button>
        </div>
      </div>

      {/* Session Title Header */}
      <div className="space-y-1">
        <div className="flex items-center justify-between">
          <p className="text-xs font-bold uppercase tracking-wider text-emerald-400">Active Workout</p>
          <button
            onClick={() => setShowExportModal(true)}
            className="text-xs font-bold text-zinc-400 hover:text-emerald-400 flex items-center gap-1 transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Routine</span>
          </button>
        </div>
        <h1 className="text-xl sm:text-2xl font-black text-white tracking-tight break-words">
          {session?.notes || 'Gym Workout'}
        </h1>
      </div>

      {/* Exercises in Session */}
      <div className="space-y-5">
        {exercises.length === 0 ? (
          <div className="p-8 rounded-3xl bg-zinc-900/40 border border-dashed border-zinc-800 text-center space-y-3">
            <p className="text-xs text-zinc-400">No exercises added to this workout yet.</p>
            <button
              onClick={() => setShowAddExerciseModal(true)}
              className="px-4 py-2.5 bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-black rounded-xl text-xs inline-flex items-center gap-1.5 shadow-lg shadow-emerald-500/20"
            >
              <Plus className="w-4 h-4 stroke-[3]" /> Add Your First Exercise
            </button>
          </div>
        ) : (
          exercises.map(se => {
            const ex = se.exercise;
            const pastSets = ex?.id ? lastTimeMap[ex.id] || [] : [];

            return (
              <div
                key={se.id}
                className="p-3.5 sm:p-4 rounded-3xl bg-zinc-900/80 border border-zinc-800/80 space-y-3 shadow-lg"
              >
                {/* Exercise Card Header: Distortion-free layout */}
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <Link
                      href={`/exercise?id=${se.exerciseId}`}
                      className="text-sm sm:text-base font-black text-white hover:text-emerald-400 inline-flex items-center gap-1.5 group break-words"
                    >
                      <span>{ex?.name}</span>
                      <ExternalLink className="w-3.5 h-3.5 text-zinc-500 group-hover:text-emerald-400 shrink-0" />
                    </Link>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {/* Status Badge */}
                    {se.finished ? (
                      se.achieved ? (
                        <span className="flex items-center gap-1 text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 whitespace-nowrap">
                          <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                          Achieved
                        </span>
                      ) : (
                        <span className="flex items-center gap-1 text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-300 border border-rose-500/30 whitespace-nowrap">
                          <XCircle className="w-3 h-3 text-rose-400" />
                          Missed
                        </span>
                      )
                    ) : null}

                    <button
                      onClick={() => se.id && toggleAnimation(se.id)}
                      className={`p-1.5 rounded-lg transition-colors ${
                        se.id && expandedAnimations[se.id]
                          ? 'text-emerald-400 bg-emerald-500/15'
                          : 'text-zinc-400 hover:text-emerald-400 hover:bg-zinc-800'
                      }`}
                      title="Toggle exercise animation"
                      aria-label="Toggle exercise animation"
                    >
                      <PlayCircle className="w-4 h-4" />
                    </button>

                    <button
                      onClick={() => handleRemoveExercise(se.id!, ex?.name || 'this exercise')}
                      className="p-1.5 text-zinc-400 hover:text-rose-400 rounded-lg hover:bg-zinc-800 transition-colors"
                      title="Remove exercise"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Inline Exercise Form Animation Preview */}
                {se.id && expandedAnimations[se.id] && (
                  <div className="w-full h-44 rounded-2xl overflow-hidden border border-zinc-800 shadow-inner">
                    <ExerciseAnimation
                      animationFile={ex?.animationFile}
                      exerciseName={ex?.name || 'Exercise'}
                      className="h-full"
                    />
                  </div>
                )}

                {/* Set Rows: Clean, responsive, distortion-free */}
                <div className="space-y-2">
                  {se.sets.map((set, setIdx) => {
                    const lastTime = pastSets[setIdx];
                    return (
                      <SetRow
                        key={set.id}
                        set={set}
                        lastTimeSet={lastTime}
                        unit={unit}
                        onUpdate={patch => handleUpdateSet(set.id!, patch)}
                        onToggleComplete={(r, w) =>
                          handleToggleComplete(set, r, w, ex?.name || 'Exercise')
                        }
                        onDelete={() => handleDeleteSet(set.id!)}
                      />
                    );
                  })}
                </div>

                {/* Actions for this exercise */}
                <div className="flex items-center justify-between pt-1">
                  <button
                    onClick={() => handleAddSet(se.id!, se.exerciseId)}
                    className="px-3 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 font-bold text-xs rounded-xl flex items-center gap-1 transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5 stroke-[2.5]" /> Add Set
                  </button>

                  <button
                    onClick={() => handleTriggerFinishExercise(se)}
                    className={`px-3 py-1.5 font-bold text-xs rounded-xl flex items-center gap-1.5 transition-all ${
                      se.finished
                        ? 'bg-zinc-800 text-zinc-400 hover:text-white'
                        : 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 hover:bg-emerald-500/30'
                    }`}
                  >
                    <Award className="w-3.5 h-3.5" />
                    <span>{se.finished ? 'Review Verdict' : 'Finish Exercise'}</span>
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Global Workout Action Buttons */}
      <div className="pt-2 space-y-2.5">
        <button
          onClick={() => setShowAddExerciseModal(true)}
          className="w-full py-3.5 rounded-2xl bg-zinc-900 hover:bg-zinc-850 border border-zinc-800 text-zinc-200 font-bold text-xs flex items-center justify-center gap-2 transition-all active:scale-[0.99]"
        >
          <Plus className="w-4 h-4 stroke-[3] text-emerald-400" />
          <span>Add Exercise</span>
        </button>

        <button
          onClick={handleFinishWorkout}
          disabled={isEndingSession}
          className="w-full py-4 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-500 text-zinc-950 font-black text-sm flex items-center justify-center gap-2 shadow-xl shadow-emerald-500/20 active:scale-[0.98] transition-all disabled:opacity-60"
        >
          <Check className="w-5 h-5 stroke-[3]" />
          <span>{isEndingSession ? 'Closing Workout...' : 'Finish Workout'}</span>
        </button>

        <button
          onClick={() => setShowEndModal(true)}
          disabled={isEndingSession}
          className="w-full py-3 rounded-2xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-rose-400 font-bold text-xs flex items-center justify-center gap-2 transition-all active:scale-[0.99] disabled:opacity-60"
        >
          <Trash2 className="w-4 h-4" />
          <span>Cancel / Discard Workout</span>
        </button>
      </div>

      {/* End / Stop Workout Confirmation Modal */}
      {showEndModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="w-full max-w-sm bg-zinc-900 border border-zinc-800 rounded-3xl p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-zinc-800">
              <h2 className="text-base font-black text-white">End Workout Session?</h2>
              <button
                onClick={() => setShowEndModal(false)}
                className="p-1.5 text-zinc-400 hover:text-white rounded-lg hover:bg-zinc-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-zinc-300 leading-relaxed">
              Choose whether to save your completed sets to workout history, or discard this session completely.
            </p>

            <div className="space-y-2.5 pt-1">
              <button
                onClick={handleFinishWorkout}
                disabled={isEndingSession}
                className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-500 text-zinc-950 font-black text-xs flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/20 active:scale-[0.98] transition-all disabled:opacity-60"
              >
                <Check className="w-4 h-4 stroke-[3]" />
                <span>Finish &amp; Save to History</span>
              </button>

              <button
                onClick={handleDiscardWorkout}
                disabled={isEndingSession}
                className="w-full py-3.5 rounded-2xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-rose-400 font-black text-xs flex items-center justify-center gap-2 active:scale-[0.98] transition-all disabled:opacity-60"
              >
                <Trash2 className="w-4 h-4" />
                <span>Discard Workout</span>
              </button>

              <button
                onClick={() => setShowEndModal(false)}
                disabled={isEndingSession}
                className="w-full py-2.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 font-bold text-xs rounded-xl transition-colors"
              >
                Keep Training
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Remove Exercise Confirmation Modal */}
      {pendingRemoveExercise && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="w-full max-w-sm bg-zinc-900 border border-zinc-800 rounded-3xl p-5 shadow-2xl space-y-4">
            <h2 className="text-base font-black text-white">Remove Exercise?</h2>
            <p className="text-xs text-zinc-300 leading-relaxed">
              Remove <span className="font-bold text-white">{pendingRemoveExercise.name}</span> and its logged sets from this session?
            </p>
            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                onClick={() => setPendingRemoveExercise(null)}
                className="py-2.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 font-bold text-xs rounded-xl transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={confirmRemoveExercise}
                className="py-2.5 bg-rose-500 hover:bg-rose-400 text-white font-black text-xs rounded-xl transition-colors"
              >
                Remove
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Export Routine Modal */}
      {showExportModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="w-full max-w-sm bg-zinc-900 border border-zinc-800 rounded-3xl p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-zinc-800">
              <h2 className="text-base font-black text-white">Export Workout Routine</h2>
              <button
                onClick={() => setShowExportModal(false)}
                className="p-1.5 text-zinc-400 hover:text-white rounded-lg hover:bg-zinc-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-zinc-300 leading-relaxed">
              Export this workout session as a reusable routine template, download as JSON, or copy as a formatted text plan.
            </p>

            <div>
              <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-wider mb-1">
                Routine Template Name
              </label>
              <input
                type="text"
                value={routineTemplateName}
                onChange={e => setRoutineTemplateName(e.target.value)}
                placeholder="e.g. My Push Day Routine"
                className="w-full px-3 py-2 bg-zinc-950 border border-zinc-800 rounded-xl text-xs text-white focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div className="space-y-2 pt-1">
              <button
                onClick={handleSaveAsRoutineTemplate}
                className="w-full p-3 rounded-2xl bg-zinc-950 hover:bg-zinc-850 border border-zinc-800 flex items-center gap-3 text-left transition-colors group"
              >
                <div className="p-2.5 rounded-xl bg-emerald-500/10 text-emerald-400 group-hover:bg-emerald-500/20 transition-colors">
                  <BookmarkPlus className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-xs font-bold text-white">Save as Routine Template</h4>
                  <p className="text-[10px] text-zinc-400">
                    Adds this workout to your saved templates in Routines
                  </p>
                </div>
              </button>

              <button
                onClick={handleDownloadRoutineJson}
                className="w-full p-3 rounded-2xl bg-zinc-950 hover:bg-zinc-850 border border-zinc-800 flex items-center gap-3 text-left transition-colors group"
              >
                <div className="p-2.5 rounded-xl bg-teal-500/10 text-teal-400 group-hover:bg-teal-500/20 transition-colors">
                  <FileDown className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-xs font-bold text-white">Download Routine JSON</h4>
                  <p className="text-[10px] text-zinc-400">
                    Export a standalone .json routine file for backup/sharing
                  </p>
                </div>
              </button>

              <button
                onClick={handleCopyRoutineSummary}
                className="w-full p-3 rounded-2xl bg-zinc-950 hover:bg-zinc-850 border border-zinc-800 flex items-center gap-3 text-left transition-colors group"
              >
                <div className="p-2.5 rounded-xl bg-sky-500/10 text-sky-400 group-hover:bg-sky-500/20 transition-colors">
                  <Copy className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-xs font-bold text-white">Copy Routine Summary</h4>
                  <p className="text-[10px] text-zinc-400">
                    Copies formatted text workout plan to clipboard
                  </p>
                </div>
              </button>
            </div>

            <button
              onClick={() => setShowExportModal(false)}
              className="w-full py-2.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 font-bold text-xs rounded-xl transition-colors"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Rest Timer Floating Banner */}
      {showRestTimer && (
        <RestTimer
          initialSeconds={restDuration}
          onFinish={() => setShowRestTimer(false)}
          onClose={() => setShowRestTimer(false)}
        />
      )}

      {/* PR Celebration Banner/Modal */}
      {activePRs && (
        <PRBadge
          prs={activePRs.prs}
          exerciseName={activePRs.exerciseName}
          unit={unit}
          onDismiss={() => setActivePRs(null)}
        />
      )}

      {/* Achieved Summary Dialog */}
      {finishingExercise && (
        <AchievedSummary
          exerciseName={finishingExercise.exercise?.name || 'Exercise'}
          sets={finishingExercise.sets}
          unit={unit}
          onConfirm={handleConfirmAchieved}
          onCancel={() => setFinishingExercise(null)}
        />
      )}

      {/* Add Exercise Modal */}
      {showAddExerciseModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="w-full max-w-sm max-h-[88dvh] sm:max-h-[80vh] flex flex-col bg-zinc-900 border border-zinc-800 rounded-3xl p-5 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between pb-3 border-b border-zinc-800 shrink-0 mb-3">
              <h2 className="text-lg font-black text-white">Add Exercise</h2>
              <button
                onClick={() => setShowAddExerciseModal(false)}
                className="p-1.5 text-zinc-400 hover:text-white rounded-lg hover:bg-zinc-800 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Search filter */}
            <div className="relative mb-3 shrink-0">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-400" />
              <input
                type="text"
                placeholder="Search exercise..."
                value={exerciseSearchQuery}
                onChange={e => setExerciseSearchQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-2 bg-zinc-950 border border-zinc-800 rounded-xl text-xs text-white focus:outline-none focus:border-emerald-500"
              />
            </div>

            {/* Exercise List */}
            <div className="flex-1 min-h-0 overflow-y-auto space-y-1.5 pr-1 overscroll-contain touch-scroll">
              {filteredExercisesToAdd.map(ex => (
                <button
                  key={ex.id}
                  onClick={() => handleSelectExercise(ex.id!)}
                  className="w-full flex items-center justify-between p-3 rounded-xl bg-zinc-950/60 hover:bg-zinc-800/80 border border-zinc-800/80 text-left transition-colors"
                >
                  <div>
                    <p className="text-xs font-bold text-white">{ex.name}</p>
                    <p className="text-[10px] text-zinc-400 capitalize">
                      {ex.bodyPart} · {ex.equipment.replace('_', ' ')}
                    </p>
                  </div>
                  <Plus className="w-4 h-4 text-emerald-400" />
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function SessionPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-zinc-400 text-xs">Loading workout...</div>}>
      <SessionLoggerContent />
    </Suspense>
  );
}
