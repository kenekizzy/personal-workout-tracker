import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import {
  CATALOG_GIF_BASE_URL,
  getAnimationSrc,
  isSvgAnimation,
  isVideoAnimation,
  searchCatalogMatches,
  type CompactCatalogEntry,
} from '../src/lib/animationCatalog';

const catalogPath = path.resolve(process.cwd(), 'public', 'exercise-catalog.json');
const catalog: CompactCatalogEntry[] = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));

describe('Exercise Animation Catalog & Fuzzy Matcher', () => {
  it('bundles a compact valid catalog with over 1,300 exercises', () => {
    expect(catalog.length).toBeGreaterThan(1300);
    for (const item of catalog.slice(0, 50)) {
      expect(item.n.length).toBeGreaterThan(0);
      expect(item.g).toMatch(/\.gif$/);
    }
  });

  it('finds accurate animation matches for custom exercise names', () => {
    const preacher = searchCatalogMatches('EZ Bar Preacher Curl', catalog, {
      bodyPart: 'Arms',
      equipment: 'barbell',
    });
    expect(preacher.length).toBeGreaterThan(0);
    expect(preacher[0].name.toLowerCase()).toContain('preacher');
    expect(preacher[0].url).toBe(`${CATALOG_GIF_BASE_URL}${preacher[0].gifFile}`);

    const smithIncline = searchCatalogMatches('Incline Smith Machine Press', catalog, {
      bodyPart: 'Chest',
      equipment: 'machine',
    });
    expect(smithIncline.length).toBeGreaterThan(0);
    expect(smithIncline[0].name.toLowerCase()).toContain('smith');
    expect(smithIncline[0].name.toLowerCase()).toContain('incline');

    const rdl = searchCatalogMatches('RDL', catalog, {
      bodyPart: 'Legs',
      equipment: 'barbell',
    });
    expect(rdl.length).toBeGreaterThan(0);
    expect(rdl[0].name.toLowerCase()).toContain('romanian deadlift');
  });

  it('resolves local filenames and remote URLs properly', () => {
    expect(getAnimationSrc('bench_press.gif')).toBe('/animations/bench_press.gif');
    expect(getAnimationSrc('https://example.com/demo.gif')).toBe('https://example.com/demo.gif');
    expect(getAnimationSrc('https://example.com/demo.mp4?v=1')).toBe('https://example.com/demo.mp4?v=1');
    expect(isVideoAnimation('https://example.com/demo.mp4?v=1')).toBe(true);
    expect(isVideoAnimation('bench_press.gif')).toBe(false);
    expect(isSvgAnimation('generic_exercise.svg')).toBe(true);
    expect(isSvgAnimation('https://example.com/demo.gif')).toBe(false);
  });
});
