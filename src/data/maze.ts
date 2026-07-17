// Classic arcade Pac-Man maze: 28 columns x 31 rows (the playfield portion of
// the original 28x36 screen; score rows excluded). Pure data + tile helpers.
//
// Characters:
//   '#' wall
//   '.' pellet            (240 total)
//   'o' power pellet      (4 total, corners)
//   ' ' empty walkable (or unreachable interior padding inside wall blocks)
//   '-' ghost house door  (ghosts only, and only when entering/leaving)
//   'T' tunnel tile       (walkable, slows ghosts, wraps at the edges)
//
// Coordinates: col 0..27 left->right, row 0..30 top->bottom.
// Pixel space assumes 8px tiles; a tile's center is at (col*8+4, row*8+4).

import type { Direction, TileCoord, TileType } from "../systems/types";
import { DIR_VECTORS } from "../systems/types";

export const MAZE_COLS = 28;
export const MAZE_ROWS = 31;
export const TILE_SIZE = 8;

/** Tunnel row (wraps horizontally). */
export const TUNNEL_ROW = 14;

export const MAZE_LAYOUT: readonly string[] = [
  "############################", // 0
  "#............##............#", // 1
  "#.####.#####.##.#####.####.#", // 2
  "#o####.#####.##.#####.####o#", // 3
  "#.####.#####.##.#####.####.#", // 4
  "#..........................#", // 5
  "#.####.##.########.##.####.#", // 6
  "#.####.##.########.##.####.#", // 7
  "#......##....##....##......#", // 8
  "######.##### ## #####.######", // 9
  "######.##### ## #####.######", // 10
  "######.##          ##.######", // 11
  "######.## ###--### ##.######", // 12
  "######.## #      # ##.######", // 13
  "TTTTTT.   #      #   .TTTTTT", // 14 (tunnel row)
  "######.## #      # ##.######", // 15
  "######.## ######## ##.######", // 16
  "######.##          ##.######", // 17
  "######.## ######## ##.######", // 18
  "######.## ######## ##.######", // 19
  "#............##............#", // 20
  "#.####.#####.##.#####.####.#", // 21
  "#.####.#####.##.#####.####.#", // 22
  "#o..##.......  .......##..o#", // 23
  "###.##.##.########.##.##.###", // 24
  "###.##.##.########.##.##.###", // 25
  "#......##....##....##......#", // 26
  "#.##########.##.##########.#", // 27
  "#.##########.##.##########.#", // 28
  "#..........................#", // 29
  "############################", // 30
];

export const TOTAL_PELLETS = 240;
export const TOTAL_POWER_PELLETS = 4;
/** All dots a level requires to clear (pellets + power pellets). */
export const TOTAL_DOTS = TOTAL_PELLETS + TOTAL_POWER_PELLETS;

const CHAR_TO_TILE: Readonly<Record<string, TileType>> = {
  "#": "wall",
  ".": "pellet",
  o: "power",
  " ": "empty",
  "-": "door",
  T: "tunnel",
};

/** Parsed static tile grid, row-major [row][col]. Pellets here are the LEVEL-START layout. */
export const TILE_GRID: readonly (readonly TileType[])[] = MAZE_LAYOUT.map(
  (rowStr) => [...rowStr].map((ch) => CHAR_TO_TILE[ch] ?? "wall"),
);

/**
 * Static tile lookup. Out-of-bounds columns on the tunnel row read as tunnel
 * (so actors mid-wrap keep valid walkability); everything else out of bounds
 * is wall.
 */
export function tileAt(col: number, row: number): TileType {
  if (row < 0 || row >= MAZE_ROWS) return "wall";
  if (col < 0 || col >= MAZE_COLS) return row === TUNNEL_ROW ? "tunnel" : "wall";
  return TILE_GRID[row][col];
}

/** Walkable for Pac-Man (never through the ghost door). */
export function isWalkable(col: number, row: number): boolean {
  const t = tileAt(col, row);
  return t !== "wall" && t !== "door";
}

/** Walkable for a ghost; the door is passable only when explicitly allowed (eyes / leaving). */
export function isGhostWalkable(col: number, row: number, allowDoor = false): boolean {
  const t = tileAt(col, row);
  if (t === "door") return allowDoor;
  return t !== "wall";
}

export function isTunnel(col: number, row: number): boolean {
  return tileAt(col, row) === "tunnel";
}

/** Neighbouring tile one step in a direction. */
export function neighbour(col: number, row: number, dir: Direction): TileCoord {
  const v = DIR_VECTORS[dir];
  return { col: col + v.x, row: row + v.y };
}

/**
 * "No up-turn" zones: in the original, non-frightened ghosts may not decide to
 * turn upward on these four tiles (directly above the ghost house, and on the
 * corridor by Pac-Man's start).
 */
export const NO_UP_TURN_TILES: readonly TileCoord[] = [
  { col: 12, row: 11 },
  { col: 15, row: 11 },
  { col: 12, row: 23 },
  { col: 15, row: 23 },
];

export function isNoUpTurnTile(col: number, row: number): boolean {
  return NO_UP_TURN_TILES.some((t) => t.col === col && t.row === row);
}

// ---- Landmark positions (pixel coords, 8px tiles, actor = tile-center based) --

const cx = (col: number): number => col * TILE_SIZE + TILE_SIZE / 2;
const cy = (row: number): number => row * TILE_SIZE + TILE_SIZE / 2;

/** X pixel exactly between columns 13 and 14 (arcade actors straddle here). */
export const HOUSE_CENTER_X = 14 * TILE_SIZE; // 112

/** Pac-Man starts between cols 13/14 on row 23, facing left. */
export const PACMAN_START = { x: HOUSE_CENTER_X, y: cy(23) };

/** Just above the door, between cols 13/14 on row 11. */
export const GHOST_DOOR_OUTSIDE = { x: HOUSE_CENTER_X, y: cy(11) };

/** Ghost house interior center (row 14). */
export const GHOST_HOUSE_CENTER = { x: HOUSE_CENTER_X, y: cy(14) };

/** Home slots inside the house. */
export const GHOST_HOUSE_SLOTS = {
  center: { x: HOUSE_CENTER_X, y: cy(14) }, // Pinky
  left: { x: 12 * TILE_SIZE, y: cy(14) }, // Inky   (between cols 11/12)
  right: { x: 16 * TILE_SIZE, y: cy(14) }, // Clyde  (between cols 15/16)
} as const;

/** Blinky starts outside, directly above the door. */
export const BLINKY_START = { ...GHOST_DOOR_OUTSIDE };

/** Fruit appears below the house, between cols 13/14 on row 17. */
export const FRUIT_POSITION = { x: HOUSE_CENTER_X, y: cy(17) };
export const FRUIT_TILE: TileCoord = { col: 13, row: 17 };

/** Scatter targets (may lie outside the maze — original behaviour). */
export const SCATTER_TARGETS: Readonly<Record<string, TileCoord>> = {
  blinky: { col: 25, row: -3 },
  pinky: { col: 2, row: -3 },
  inky: { col: 27, row: 32 },
  clyde: { col: 0, row: 32 },
};

/** Fresh mutable pellet map for a level: 0 none, 1 pellet, 2 power. Row-major. */
export function createPelletMap(): number[][] {
  return MAZE_LAYOUT.map((rowStr) =>
    [...rowStr].map((ch) => (ch === "." ? 1 : ch === "o" ? 2 : 0)),
  );
}

/** Pixel helpers. */
export const tileCenterX = cx;
export const tileCenterY = cy;
export function pixelToTile(px: number): number {
  return Math.floor(px / TILE_SIZE);
}
