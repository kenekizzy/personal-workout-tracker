export const CATALOG_GIF_BASE_URL =
  'https://raw.githubusercontent.com/hasaneyldrm/exercises-dataset/main/videos/';

export const ANIMATION_CACHE_NAME = 'workout-tracker-animations-v1';

export interface CompactCatalogEntry {
  /** Exercise name */
  n: string;
  /** Mapped body part (Chest, Back, Shoulders, Legs, Arms, Core) */
  b: string;
  /** Mapped equipment */
  e: string;
  /** GIF filename under videos/ */
  g: string;
}

export interface CatalogAnimationMatch {
  name: string;
  bodyPart: string;
  equipment: string;
  gifFile: string;
  url: string;
  score: number;
}

const SYNONYM_MAP: Record<string, string[]> = {
  db: ['dumbbell'],
  bb: ['barbell'],
  ez: ['ez', 'barbell'],
  ohp: ['overhead', 'press'],
  rdl: ['romanian', 'deadlift'],
  sldl: ['stiff', 'leg', 'deadlift'],
  bicep: ['biceps', 'curl'],
  biceps: ['bicep', 'curl'],
  tricep: ['triceps'],
  triceps: ['tricep'],
  abs: ['ab', 'waist'],
  ab: ['abs'],
  pushup: ['push', 'up'],
  pushups: ['push', 'up'],
  pullup: ['pull', 'up'],
  pullups: ['pull', 'up'],
  chinup: ['chin', 'up'],
  chinups: ['chin', 'up'],
  pulldown: ['pulldown', 'pull'],
  pushdown: ['pushdown'],
  skullcrusher: ['skull', 'crusher'],
  skullcrushers: ['skull', 'crusher'],
  pec: ['chest', 'fly'],
  delt: ['rear', 'shoulder'],
  delts: ['rear', 'shoulder'],
  glute: ['glutes', 'hip'],
  hamstring: ['leg', 'curl'],
  quad: ['leg', 'extension'],
  calf: ['calf'],
  calves: ['calf'],
};

function normalizeToken(token: string): string {
  if (token.length > 3 && token.endsWith('s') && !token.endsWith('ss')) {
    return token.slice(0, -1);
  }
  return token;
}

function tokenize(text: string): string[] {
  const raw = text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  const expanded: string[] = [];
  for (const t of raw) {
    const syns = SYNONYM_MAP[t];
    if (syns) {
      expanded.push(...syns.map(normalizeToken));
    } else {
      expanded.push(normalizeToken(t));
    }
  }
  return Array.from(new Set(expanded));
}

export function isExternalOrDataUrl(fileOrUrl: string): boolean {
  return /^(https?:\/\/|data:|blob:|\/)/i.test(fileOrUrl);
}

export function getAnimationSrc(fileOrUrl: string): string {
  if (isExternalOrDataUrl(fileOrUrl)) {
    return fileOrUrl;
  }
  return `/animations/${fileOrUrl}`;
}

export function getAnimationExtension(fileOrUrl: string): string {
  const clean = fileOrUrl.split('?')[0].split('#')[0].toLowerCase();
  const dot = clean.lastIndexOf('.');
  return dot >= 0 ? clean.slice(dot) : '';
}

export function isVideoAnimation(fileOrUrl: string): boolean {
  const ext = getAnimationExtension(fileOrUrl);
  return ext === '.mp4' || ext === '.webm';
}

export function isSvgAnimation(fileOrUrl: string): boolean {
  return getAnimationExtension(fileOrUrl) === '.svg';
}

export function searchCatalogMatches(
  query: string,
  catalog: CompactCatalogEntry[],
  options?: { bodyPart?: string; equipment?: string; limit?: number }
): CatalogAnimationMatch[] {
  const trimmed = query.trim().toLowerCase();
  if (trimmed.length < 2 || catalog.length === 0) return [];

  const queryTokens = tokenize(trimmed);
  if (queryTokens.length === 0) return [];

  const limit = options?.limit ?? 6;
  const targetBodyPart = options?.bodyPart?.toLowerCase();
  const targetEquipment = options?.equipment?.toLowerCase();

  const results: CatalogAnimationMatch[] = [];

  for (const item of catalog) {
    const itemNameLower = item.n.toLowerCase();
    const itemTokens = tokenize(itemNameLower);
    const itemTokenSet = new Set(itemTokens);

    let nameScore = 0;
    let matchedCount = 0;

    if (itemNameLower === trimmed) {
      nameScore += 100;
      matchedCount = queryTokens.length;
    } else {
      if (itemNameLower.includes(trimmed)) {
        nameScore += 36;
      }

      for (const qt of queryTokens) {
        if (itemTokenSet.has(qt)) {
          nameScore += 16;
          matchedCount++;
        } else if (itemTokens.some(it => it.startsWith(qt) || (qt.length >= 4 && it.includes(qt)))) {
          nameScore += 9;
          matchedCount++;
        }
      }
    }

    if (matchedCount === 0) continue;

    // Reward high coverage of the user's query terms
    const coverage = matchedCount / queryTokens.length;
    let totalScore = nameScore + coverage * 24;

    // Slight preference for matching body part and equipment
    if (targetBodyPart && item.b.toLowerCase() === targetBodyPart) {
      totalScore += 7;
    }
    if (targetEquipment && item.e.toLowerCase() === targetEquipment) {
      totalScore += 7;
    }

    // Prefer cleaner canonical names over overly verbose niche variants
    const extraWords = Math.max(0, itemTokens.length - matchedCount);
    totalScore -= extraWords * 1.2;

    if (totalScore >= 18) {
      results.push({
        name: item.n,
        bodyPart: item.b,
        equipment: item.e,
        gifFile: item.g,
        url: `${CATALOG_GIF_BASE_URL}${item.g}`,
        score: totalScore,
      });
    }
  }

  results.sort((a, b) => b.score - a.score || a.name.length - b.name.length);
  return results.slice(0, limit);
}

let catalogCache: CompactCatalogEntry[] | null = null;
let catalogLoadingPromise: Promise<CompactCatalogEntry[]> | null = null;

export async function loadExerciseCatalog(): Promise<CompactCatalogEntry[]> {
  if (catalogCache) return catalogCache;
  if (typeof window === 'undefined' || typeof fetch !== 'function') return [];

  if (!catalogLoadingPromise) {
    catalogLoadingPromise = fetch('/exercise-catalog.json')
      .then(res => (res.ok ? res.json() : []))
      .then((data: unknown) => {
        catalogCache = Array.isArray(data) ? (data as CompactCatalogEntry[]) : [];
        return catalogCache;
      })
      .catch(() => {
        catalogLoadingPromise = null;
        return [];
      });
  }
  return catalogLoadingPromise;
}

export async function findBestCatalogAnimation(
  exerciseName: string,
  bodyPart?: string,
  equipment?: string
): Promise<CatalogAnimationMatch | null> {
  const catalog = await loadExerciseCatalog();
  const matches = searchCatalogMatches(exerciseName, catalog, {
    bodyPart,
    equipment,
    limit: 1,
  });
  return matches[0] ?? null;
}

/** Proactively caches a remote animation URL in Cache Storage so it works offline in the gym */
export async function cacheAnimationUrl(url?: string): Promise<void> {
  if (!url || !url.startsWith('http')) return;
  if (typeof window === 'undefined' || !('caches' in window)) return;

  try {
    const cache = await caches.open(ANIMATION_CACHE_NAME);
    const existing = await cache.match(url);
    if (existing) return;

    const res = await fetch(url, { mode: 'cors' });
    if (res.ok) {
      await cache.put(url, res);
    }
  } catch {
    // Offline or blocked — will cache automatically next time it loads online
  }
}
