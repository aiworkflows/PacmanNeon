// Shared, framework-agnostic types for the Pac-Man simulation.
// No Phaser, no DOM. Pure data + enums.

export type Direction = "up" | "down" | "left" | "right";

export const DIRECTIONS: readonly Direction[] = ["up", "down", "left", "right"];

/** Unit vector per direction in tile space (y+ is down). */
export const DIR_VECTORS: Readonly<Record<Direction, { x: number; y: number }>> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

export const OPPOSITE: Readonly<Record<Direction, Direction>> = {
  up: "down",
  down: "up",
  left: "right",
  right: "left",
};

/** Tie-break decision priority for ghost target selection: up > left > down > right. */
export const DIRECTION_PRIORITY: readonly Direction[] = ["up", "left", "down", "right"];

export type GhostName = "blinky" | "pinky" | "inky" | "clyde";

export const GHOST_NAMES: readonly GhostName[] = ["blinky", "pinky", "inky", "clyde"];

/** High-level global mode driven by the scatter/chase schedule. */
export type GlobalMode = "scatter" | "chase";

/**
 * Per-ghost visible mode used by the renderer. `frightenedFlashing` is the
 * end-of-fright warning; `eyes` is the eaten-and-returning state.
 */
export type GhostMode =
  | "inHouse"
  | "leavingHouse"
  | "scatter"
  | "chase"
  | "frightened"
  | "frightenedFlashing"
  | "eyes";

export type GameState =
  | "attract"
  | "ready"
  | "playing"
  | "dying"
  | "levelComplete"
  | "gameOver";

export type TileType =
  | "wall"
  | "pellet"
  | "power"
  | "empty"
  | "door"
  | "tunnel";

export interface TileCoord {
  col: number;
  row: number;
}

// ---- Snapshot types (what the renderer polls each frame) ---------------------

export interface PacmanSnapshot {
  tileX: number;
  tileY: number;
  pixelX: number;
  pixelY: number;
  dir: Direction;
  moving: boolean;
  /** Current speed in pixels/second (8px tiles). */
  speed: number;
}

export interface GhostSnapshot {
  name: GhostName;
  mode: GhostMode;
  tileX: number;
  tileY: number;
  pixelX: number;
  pixelY: number;
  dir: Direction;
  /** Current AI target tile, exposed for debug overlays. */
  target: TileCoord;
}

export interface FruitSnapshot {
  type: FruitType | null;
  active: boolean;
  /** Pixel position (8px tiles). */
  x: number;
  y: number;
  points: number;
}

export type FruitType =
  | "cherry"
  | "strawberry"
  | "orange"
  | "apple"
  | "melon"
  | "galaxian"
  | "bell"
  | "key";

export interface GameSnapshot {
  state: GameState;
  level: number;
  score: number;
  highScore: number;
  lives: number;
  pacman: PacmanSnapshot;
  ghosts: GhostSnapshot[];
  /** Total dots (pellets + power) remaining this level. */
  pelletsRemaining: number;
  /**
   * Per-tile pellet map, row-major [row][col]. 0 = none, 1 = pellet, 2 = power.
   * The renderer diffs this to clear eaten dots.
   */
  pelletMap: number[][];
  fruit: FruitSnapshot;
  ghostCombo: number;
  /** Remaining frightened time in seconds (0 when not frightened). */
  frightenedRemaining: number;
  globalMode: GlobalMode;
}

/** Injectable persistence for the high score (default: in-memory). */
export interface HighScoreStorage {
  get(): number;
  set(value: number): void;
}
