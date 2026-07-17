// Per-level parameter tables, following the arcade values (Pac-Man Dossier).
// Pure data. Speeds are expressed as a fraction of the 75.75757 px/s base.

import type { FruitType } from "../systems/types";

/** Arcade movement base speed at "100%", in pixels/second (8px tiles). */
export const BASE_SPEED_PX_S = 75.75757;

export interface LevelSpec {
  level: number;
  /** Pac-Man speed fraction (of base). */
  pacSpeed: number;
  /** Pac-Man speed fraction while energized. */
  pacFrightSpeed: number;
  /** Frightened duration in seconds (0 = no frightened state, ghosts only reverse). */
  frightSeconds: number;
  /** Number of end-of-fright flashes. */
  frightFlashes: number;
  /** Cruise Elroy phase 1: dots remaining threshold (phase 2 = half of this). */
  elroyDots: number;
  fruit: FruitType;
  fruitPoints: number;
  /** Scatter/chase schedule, seconds; last entry runs forever (chase). */
  modeSchedule: readonly number[];
  /** Ghost-house per-ghost dot limits for release. */
  houseDotLimits: { pinky: number; inky: number; clyde: number };
  /** Seconds without a dot eaten before the next housed ghost is force-released. */
  noDotReleaseSeconds: number;
}

/** Frightened time (s) per level, arcade table; levels beyond the table are 0. */
const FRIGHT_SECONDS: readonly number[] = [
  6, 5, 4, 3, 2, 5, 2, 2, 1, 5, 2, 1, 1, 3, 1, 1, 0, 1, 0,
];

/** Fright flash counts per level (paired with the table above). */
const FRIGHT_FLASHES: readonly number[] = [
  5, 5, 5, 5, 5, 5, 5, 5, 3, 5, 5, 3, 3, 5, 3, 3, 0, 3, 0,
];

/** Cruise Elroy phase-1 dot thresholds per level (arcade table; 120 from L19). */
const ELROY_DOTS: readonly number[] = [
  20, 30, 40, 40, 40, 50, 50, 50, 60, 60, 60, 80, 80, 80, 100, 100, 100, 100,
];

/**
 * Scatter/chase alternation, seconds. Index pattern:
 * scatter, chase, scatter, chase, scatter, chase, scatter, then chase forever.
 * 1/60 s entries reproduce the arcade's single-frame final scatter.
 */
const MODE_SCHEDULE_L1: readonly number[] = [7, 20, 7, 20, 5, 20, 5];
const MODE_SCHEDULE_L2_4: readonly number[] = [7, 20, 7, 20, 5, 1033, 1 / 60];
const MODE_SCHEDULE_L5: readonly number[] = [5, 20, 5, 20, 5, 1037, 1 / 60];

interface FruitEntry {
  fruit: FruitType;
  points: number;
}

/** Fruit per level: L1 cherry ... L13+ key. */
export function fruitForLevel(level: number): FruitEntry {
  if (level <= 1) return { fruit: "cherry", points: 100 };
  if (level === 2) return { fruit: "strawberry", points: 300 };
  if (level <= 4) return { fruit: "orange", points: 500 };
  if (level <= 6) return { fruit: "apple", points: 700 };
  if (level <= 8) return { fruit: "melon", points: 1000 };
  if (level <= 10) return { fruit: "galaxian", points: 2000 };
  if (level <= 12) return { fruit: "bell", points: 3000 };
  return { fruit: "key", points: 5000 };
}

/** Dots-eaten milestones at which fruit appears (once each per level). */
export const FRUIT_TRIGGER_DOTS: readonly number[] = [70, 170];
/** Fruit lifetime window in seconds [min, max) — randomized per spawn. */
export const FRUIT_DURATION_RANGE: readonly [number, number] = [9, 10];

// ---- Ghost speed fractions (per phase-1 brief; arcade scales some per level) --

export const GHOST_SPEED = {
  normal: 0.75,
  frightened: 0.5,
  tunnel: 0.4,
  eyes: 1.5,
  elroy1: 0.8,
  elroy2: 0.85,
  house: 0.4,
} as const;

/** Pac-Man pauses after eating (in 1/60s ticks). */
export const PELLET_FREEZE_TICKS = 1;
export const POWER_PELLET_FREEZE_TICKS = 3;

// ---- Scoring constants -------------------------------------------------------

export const PELLET_SCORE = 10;
export const POWER_PELLET_SCORE = 50;
/** Ghost combo scores within one power pellet: 200, 400, 800, 1600. */
export const GHOST_COMBO_SCORES: readonly number[] = [200, 400, 800, 1600];
export const EXTRA_LIFE_SCORE = 10000;
export const STARTING_LIVES = 3;

function pacSpeedFor(level: number): number {
  if (level === 1) return 0.8;
  if (level <= 4) return 0.9;
  if (level <= 20) return 1.0;
  return 0.9;
}

function pacFrightSpeedFor(level: number): number {
  if (level === 1) return 0.9;
  if (level <= 4) return 0.95;
  return 1.0;
}

function houseDotLimitsFor(level: number): LevelSpec["houseDotLimits"] {
  if (level === 1) return { pinky: 0, inky: 30, clyde: 60 };
  if (level === 2) return { pinky: 0, inky: 0, clyde: 50 };
  return { pinky: 0, inky: 0, clyde: 0 };
}

const at = (table: readonly number[], level: number, fallback: number): number =>
  level - 1 < table.length ? table[level - 1] : fallback;

/** Build the full parameter set for a level (1-based). */
export function getLevelSpec(level: number): LevelSpec {
  const lvl = Math.max(1, Math.floor(level));
  const { fruit, points } = fruitForLevel(lvl);
  return {
    level: lvl,
    pacSpeed: pacSpeedFor(lvl),
    pacFrightSpeed: pacFrightSpeedFor(lvl),
    frightSeconds: at(FRIGHT_SECONDS, lvl, 0),
    frightFlashes: at(FRIGHT_FLASHES, lvl, 0),
    elroyDots: at(ELROY_DOTS, lvl, 120),
    fruit,
    fruitPoints: points,
    modeSchedule:
      lvl === 1 ? MODE_SCHEDULE_L1 : lvl <= 4 ? MODE_SCHEDULE_L2_4 : MODE_SCHEDULE_L5,
    houseDotLimits: houseDotLimitsFor(lvl),
    noDotReleaseSeconds: lvl <= 4 ? 4 : 3,
  };
}
