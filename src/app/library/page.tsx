'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Search, Plus, Dumbbell, ChevronRight, Filter, X, Sparkles, Check } from 'lucide-react';
import { getAllExercises, createExercise } from '../../lib/data/exercises';
import { ensureSeeded, resolveExerciseAnimation } from '../../lib/seed';
import {
  cacheAnimationUrl,
  getAnimationSrc,
  isSvgAnimation,
  isVideoAnimation,
  loadExerciseCatalog,
  searchCatalogMatches,
  type CompactCatalogEntry,
} from '../../lib/animationCatalog';
import { getBestPRsForExercise } from '../../lib/data/prs';
import { formatWeight, type WeightUnit } from '../../lib/units';
import { getSetting } from '../../lib/data/settings';
import { ExerciseAnimation } from '../../components/ExerciseAnimation';
import type { Exercise, Equipment } from '../../lib/types';

const BODY_PARTS = ['All', 'Chest', 'Back', 'Shoulders', 'Legs', 'Arms', 'Core'];

export default function LibraryPage() {
  const [exercises, setExercises] = useState<Exercise[]>([]);
  const [selectedBodyPart, setSelectedBodyPart] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [prMap, setPrMap] = useState<Record<number, number | undefined>>({});
  const [unit, setUnit] = useState<WeightUnit>('kg');
  const [showAddModal, setShowAddModal] = useState(false);

  // New exercise form state
  const [newName, setNewName] = useState('');
  const [newBodyPart, setNewBodyPart] = useState('Chest');
  const [newEquipment, setNewEquipment] = useState<Equipment>('barbell');
  const [newNotes, setNewNotes] = useState('');
  const [customAnimationUrl, setCustomAnimationUrl] = useState('');

  // Animation catalog matching state
  const [catalog, setCatalog] = useState<CompactCatalogEntry[]>([]);
  const [selectedMatchUrl, setSelectedMatchUrl] = useState<string | null>(null);
  const [disableAutoAnimation, setDisableAutoAnimation] = useState(false);

  const loadData = async () => {
    await ensureSeeded();
    const list = await getAllExercises();
    setExercises(list);
    const userUnit = await getSetting<WeightUnit>('unit', 'kg');
    setUnit(userUnit);

    // Fetch best weight PR per exercise
    const prs: Record<number, number | undefined> = {};
    for (const ex of list) {
      if (ex.id) {
        const best = await getBestPRsForExercise(ex.id);
        prs[ex.id] = best.weight?.value;
      }
    }
    setPrMap(prs);
  };

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    if (!showAddModal || catalog.length > 0) return;
    loadExerciseCatalog().then(setCatalog);
  }, [showAddModal, catalog.length]);

  const catalogMatches = useMemo(() => {
    if (!newName.trim() || catalog.length === 0) return [];
    return searchCatalogMatches(newName, catalog, {
      bodyPart: newBodyPart,
      equipment: newEquipment,
      limit: 5,
    });
  }, [newName, newBodyPart, newEquipment, catalog]);

  const activeAnimationFile = useMemo(() => {
    const trimmedCustom = customAnimationUrl.trim();
    if (trimmedCustom) return trimmedCustom;
    if (disableAutoAnimation) return undefined;
    if (selectedMatchUrl && catalogMatches.some(m => m.url === selectedMatchUrl)) {
      return selectedMatchUrl;
    }
    return catalogMatches[0]?.url;
  }, [customAnimationUrl, disableAutoAnimation, selectedMatchUrl, catalogMatches]);

  const filteredExercises = exercises.filter(ex => {
    const matchesBodyPart =
      selectedBodyPart === 'All' ||
      ex.bodyPart.toLowerCase() === selectedBodyPart.toLowerCase();
    const q = searchQuery.toLowerCase().trim();
    const matchesQuery =
      !q ||
      ex.name.toLowerCase().includes(q) ||
      ex.equipment.toLowerCase().includes(q) ||
      ex.bodyPart.toLowerCase().includes(q);
    return matchesBodyPart && matchesQuery;
  });

  const resetModalState = () => {
    setNewName('');
    setNewNotes('');
    setCustomAnimationUrl('');
    setSelectedMatchUrl(null);
    setDisableAutoAnimation(false);
    setShowAddModal(false);
  };

  const handleCreateExercise = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;

    const chosenAnimation = activeAnimationFile || undefined;

    await createExercise({
      name: newName.trim(),
      bodyPart: newBodyPart,
      equipment: newEquipment,
      animationFile: chosenAnimation,
      notes: newNotes.trim() || undefined,
    });

    if (chosenAnimation) {
      // Cache remote GIF in background so it works offline on next gym visit
      cacheAnimationUrl(chosenAnimation);
    }

    resetModalState();
    await loadData();
  };

  return (
    <div className="space-y-5 animate-in fade-in duration-300">
      {/* Header */}
      <header className="flex items-center justify-between pt-2">
        <div>
          <h1 className="text-2xl font-black text-white tracking-tight">Exercise Library</h1>
          <p className="text-xs text-zinc-400 mt-0.5">{exercises.length} exercises cataloged</p>
        </div>
        <button
          onClick={() => setShowAddModal(true)}
          className="px-3.5 py-2 bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-black rounded-xl text-xs flex items-center gap-1.5 shadow-lg shadow-emerald-500/20 active:scale-95 transition-all"
        >
          <Plus className="w-4 h-4 stroke-[3]" />
          <span>New</span>
        </button>
      </header>

      {/* Search Input */}
      <div className="relative">
        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-400" />
        <input
          type="text"
          placeholder="Search by name, muscle, or equipment..."
          value={searchQuery}
          onChange={e => setSearchQuery(e.target.value)}
          className="w-full pl-10 pr-4 py-2.5 bg-zinc-900 border border-zinc-800 rounded-2xl text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-emerald-500/50"
        />
        {searchQuery && (
          <button
            onClick={() => setSearchQuery('')}
            className="absolute right-3.5 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-300"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Muscle Group Filter Pills */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
        {BODY_PARTS.map(part => {
          const isActive = selectedBodyPart === part;
          return (
            <button
              key={part}
              onClick={() => setSelectedBodyPart(part)}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all ${
                isActive
                  ? 'bg-emerald-500 text-zinc-950 shadow-md shadow-emerald-500/20'
                  : 'bg-zinc-900 text-zinc-400 hover:text-zinc-200 border border-zinc-800'
              }`}
            >
              {part}
            </button>
          );
        })}
      </div>

      {/* Exercise List */}
      <div className="space-y-2">
        {filteredExercises.length === 0 ? (
          <div className="p-8 rounded-2xl bg-zinc-900/40 border border-dashed border-zinc-800 text-center">
            <Filter className="w-8 h-8 text-zinc-600 mx-auto mb-2" />
            <p className="text-xs text-zinc-400">No exercises found matching your filter.</p>
          </div>
        ) : (
          filteredExercises.map(ex => {
            const bestWeight = ex.id ? prMap[ex.id] : undefined;
            const animFile = resolveExerciseAnimation(ex.name, ex.animationFile);
            const hasCustomThumb =
              Boolean(animFile) && !isSvgAnimation(animFile) && !isVideoAnimation(animFile);
            return (
              <Link
                key={ex.id}
                href={`/exercise?id=${ex.id}`}
                className="flex items-center justify-between p-3.5 rounded-2xl bg-zinc-900/90 border border-zinc-800 hover:border-zinc-700 transition-all active:scale-[0.99] group"
              >
                <div className="flex items-center gap-3">
                  {hasCustomThumb ? (
                    <div className="w-11 h-11 rounded-xl bg-white p-0.5 overflow-hidden shrink-0 border border-zinc-700/60 flex items-center justify-center">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={getAnimationSrc(animFile)}
                        alt={ex.name}
                        loading="lazy"
                        className="w-full h-full object-contain"
                      />
                    </div>
                  ) : (
                    <div className="p-2.5 bg-zinc-800/80 rounded-xl text-zinc-400 group-hover:text-emerald-400 transition-colors shrink-0">
                      <Dumbbell className="w-4 h-4" />
                    </div>
                  )}
                  <div>
                    <h3 className="text-xs font-bold text-white group-hover:text-emerald-300 transition-colors">
                      {ex.name}
                    </h3>
                    <div className="flex items-center gap-2 mt-1">
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-zinc-800 text-zinc-400 uppercase tracking-wide">
                        {ex.bodyPart}
                      </span>
                      <span className="text-[10px] text-zinc-400 capitalize">
                        {ex.equipment.replace('_', ' ')}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {bestWeight !== undefined && (
                    <div className="text-right">
                      <p className="text-[9px] font-bold text-zinc-400 uppercase tracking-wider">PR</p>
                      <p className="text-xs font-black text-amber-400 font-mono">
                        {formatWeight(bestWeight, unit)}
                      </p>
                    </div>
                  )}
                  <ChevronRight className="w-4 h-4 text-zinc-400 group-hover:translate-x-0.5 transition-transform" />
                </div>
              </Link>
            );
          })
        )}
      </div>

      {/* Add Custom Exercise Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="w-full max-w-sm max-h-[90dvh] sm:max-h-[85vh] flex flex-col bg-zinc-900 border border-zinc-800 rounded-3xl p-5 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between pb-3 border-b border-zinc-800 shrink-0">
              <h2 className="text-lg font-black text-white">New Exercise</h2>
              <button
                onClick={resetModalState}
                className="p-1.5 text-zinc-400 hover:text-white rounded-lg hover:bg-zinc-800 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form
              onSubmit={handleCreateExercise}
              className="flex-1 min-h-0 overflow-y-auto py-3 space-y-4 pr-1 overscroll-contain touch-scroll"
            >
              <div>
                <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1">
                  Exercise Name
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Incline Smith Machine Press"
                  value={newName}
                  onChange={e => {
                    setNewName(e.target.value);
                    setSelectedMatchUrl(null);
                  }}
                  className="w-full px-3.5 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-xs text-white focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1">
                    Muscle Group
                  </label>
                  <select
                    value={newBodyPart}
                    onChange={e => setNewBodyPart(e.target.value)}
                    className="w-full px-3 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-xs text-white focus:outline-none focus:border-emerald-500"
                  >
                    {BODY_PARTS.filter(p => p !== 'All').map(p => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1">
                    Equipment
                  </label>
                  <select
                    value={newEquipment}
                    onChange={e => setNewEquipment(e.target.value as Equipment)}
                    className="w-full px-3 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-xs text-white focus:outline-none focus:border-emerald-500"
                  >
                    <option value="barbell">Barbell</option>
                    <option value="dumbbell">Dumbbell</option>
                    <option value="machine">Machine</option>
                    <option value="cable">Cable</option>
                    <option value="bodyweight">Bodyweight</option>
                    <option value="weighted_bodyweight">Weighted Bodyweight</option>
                    <option value="band">Resistance Band</option>
                  </select>
                </div>
              </div>

              {/* Automatic Animation Match & Live Preview */}
              {newName.trim().length >= 2 && (
                <div className="p-3 rounded-2xl bg-zinc-950/90 border border-zinc-800 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-400 flex items-center gap-1">
                      <Sparkles className="w-3.5 h-3.5" />
                      Matched Animation
                    </span>
                    {catalogMatches.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setDisableAutoAnimation(prev => !prev);
                          setCustomAnimationUrl('');
                        }}
                        className="text-[10px] font-semibold text-zinc-400 hover:text-zinc-200"
                      >
                        {disableAutoAnimation ? 'Enable match' : 'Skip animation'}
                      </button>
                    )}
                  </div>

                  {activeAnimationFile ? (
                    <div className="w-full h-36 rounded-xl overflow-hidden border border-zinc-800">
                      <ExerciseAnimation
                        animationFile={activeAnimationFile}
                        exerciseName={newName.trim()}
                        className="h-full"
                      />
                    </div>
                  ) : (
                    <p className="text-[11px] text-zinc-500 py-2 text-center">
                      {disableAutoAnimation
                        ? 'Animation skipped (default icon will be used).'
                        : 'No exact match found — try another name or paste a GIF URL below.'}
                    </p>
                  )}

                  {!disableAutoAnimation && catalogMatches.length > 1 && !customAnimationUrl.trim() && (
                    <div className="space-y-1">
                      <p className="text-[10px] text-zinc-400 font-semibold">Pick a closer match:</p>
                      <div className="flex flex-wrap gap-1.5">
                        {catalogMatches.slice(0, 4).map(match => {
                          const isSelected = activeAnimationFile === match.url;
                          return (
                            <button
                              key={match.gifFile}
                              type="button"
                              onClick={() => {
                                setSelectedMatchUrl(match.url);
                                setDisableAutoAnimation(false);
                              }}
                              className={`px-2 py-1 rounded-lg text-[10px] font-semibold capitalize transition-all flex items-center gap-1 ${
                                isSelected
                                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                                  : 'bg-zinc-900 text-zinc-400 hover:text-zinc-200 border border-zinc-800'
                              }`}
                            >
                              {isSelected && <Check className="w-2.5 h-2.5 shrink-0" />}
                              <span className="truncate max-w-[140px]">{match.name}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1">
                  Custom Animation URL (Optional)
                </label>
                <input
                  type="url"
                  placeholder="https://... (.gif, .webp, .mp4)"
                  value={customAnimationUrl}
                  onChange={e => {
                    setCustomAnimationUrl(e.target.value);
                    if (e.target.value.trim()) setDisableAutoAnimation(false);
                  }}
                  className="w-full px-3.5 py-2 bg-zinc-950 border border-zinc-800 rounded-xl text-xs text-white placeholder-zinc-600 focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1">
                  Notes (Optional)
                </label>
                <input
                  type="text"
                  placeholder="Form cues, bench angles, etc."
                  value={newNotes}
                  onChange={e => setNewNotes(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-xs text-white focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-2 pt-2">
                <button
                  type="button"
                  onClick={resetModalState}
                  className="py-2.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 font-bold text-xs rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="py-2.5 bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-black text-xs rounded-xl shadow-lg shadow-emerald-500/20"
                >
                  Save Exercise
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
