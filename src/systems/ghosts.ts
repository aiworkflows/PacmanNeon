// Ghost AI: authentic per-ghost targeting (including the Pinky/Inky up-bug),
// tile-center decisions with up>left>down tie-break, no-reverse rule,
// no-up-turn zones, frightened RNG walk, ghost-house bounce/leave/eyes logic,
// tunnel slowdown and Cruise Elroy.

import { BASE_SPEED_PX_S, GHOST_SPEED, getLevelSpec } from "../data/levels";
import {
  BLINKY_START,
  GHOST_DOOR_OUTSIDE,
  GHOST_HOUSE_CENTER,
  GHOST_HOUSE_SLOTS,
  HOUSE_CENTER_X,
  MAZE_COLS,
  SCATTER_TARGETS,
  TILE_SIZE,
  isGhostWalkable,
  isNoUpTurnTile,
  isTunnel,
  neighbour,
  pixelToTile,
  tileCenterX,
  tileCenterY,
} from "../data/maze";
import type { Rng } from "./rng";
import type {
  Direction,
  GhostMode,
  GhostName,
  GhostSnapshot,
  GlobalMode,
  TileCoord,
} from "./types";
import { DIRECTION_PRIORITY, DIR_VECTORS, OPPOSITE } from "./types";

const WRAP_MIN = -TILE_SIZE;
const WRAP_MAX = MAZE_COLS * TILE_SIZE + TILE_SIZE;
const WRAP_SPAN = WRAP_MAX - WRAP_MIN;

/** In-house vertical bounce amplitude around the slot center (px). */
const BOUNCE_AMPLITUDE = 3;

/** Everything a ghost needs to make decisions this tick. */
export interface GhostContext {
  globalMode: GlobalMode;
  level: number;
  pacTile: TileCoord;
  pacDir: Direction;
  blinkyTile: TileCoord;
  dotsRemaining: number;
  /** Cruise Elroy is suspended while Clyde has not (re)entered the maze. */
  clydeOut: boolean;
  rng: Rng;
}

interface StartPose {
  x: number;
  y: number;
  dir: Direction;
  mode: GhostMode;
}

const START_POSES: Readonly<Record<GhostName, StartPose>> = {
  blinky: { x: BLINKY_START.x, y: BLINKY_START.y, dir: "left", mode: "scatter" },
  pinky: { x: GHOST_HOUSE_SLOTS.center.x, y: GHOST_HOUSE_SLOTS.center.y, dir: "down", mode: "inHouse" },
  inky: { x: GHOST_HOUSE_SLOTS.left.x, y: GHOST_HOUSE_SLOTS.left.y, dir: "up", mode: "inHouse" },
  clyde: { x: GHOST_HOUSE_SLOTS.right.x, y: GHOST_HOUSE_SLOTS.right.y, dir: "up", mode: "inHouse" },
};

export class Ghost {
  x = 0;
  y = 0;
  dir: Direction = "left";
  mode: GhostMode = "scatter";
  /** Per-ghost dot counter for house release (level 1-2 limits). */
  dotCounter = 0;
  /** Last AI target, exposed for debug rendering. */
  lastTarget: TileCoord;

  private homeX = 0;
  private homeY = 0;
  private lastDecision: TileCoord | null = null;
  /** Eyes have reached the door and are descending into the house. */
  private enteringHouse = false;

  constructor(public readonly name: GhostName) {
    this.lastTarget = { ...SCATTER_TARGETS[name] };
  }

  resetPosition(globalMode: GlobalMode): void {
    const pose = START_POSES[this.name];
    this.x = pose.x;
    this.y = pose.y;
    this.dir = pose.dir;
    this.mode = pose.mode === "inHouse" ? "inHouse" : globalMode;
    this.homeX = pose.x;
    this.homeY = pose.y;
    this.lastDecision = null;
    this.enteringHouse = false;
    this.lastTarget = { ...SCATTER_TARGETS[this.name] };
  }

  get tileX(): number {
    return pixelToTile(this.x);
  }

  get tileY(): number {
    return pixelToTile(this.y);
  }

  get isFrightened(): boolean {
    return this.mode === "frightened" || this.mode === "frightenedFlashing";
  }

  get isOutside(): boolean {
    return (
      this.mode === "scatter" ||
      this.mode === "chase" ||
      this.isFrightened ||
      this.mode === "eyes"
    );
  }

  /** Dangerous to Pac-Man (collision kills). */
  get isDeadly(): boolean {
    return this.mode === "scatter" || this.mode === "chase";
  }

  /** Instruction from the simulation: flip 180° (mode-change rule). */
  reverse(): void {
    if (this.mode === "eyes" || this.mode === "inHouse" || this.mode === "leavingHouse") return;
    this.dir = OPPOSITE[this.dir];
  }

  /** Eaten by Pac-Man while frightened. */
  becomeEyes(): void {
    this.mode = "eyes";
    this.enteringHouse = false;
    this.lastDecision = null;
  }

  releaseFromHouse(): void {
    if (this.mode !== "inHouse") return;
    this.mode = "leavingHouse";
  }

  /**
   * Advance one tick. Returns the mode the ghost transitioned to, if a
   * self-driven transition happened (leavingHouse->outside, eyes->revived),
   * so the simulation can emit ghostStateChanged.
   */
  tick(dt: number, ctx: GhostContext): GhostMode | null {
    switch (this.mode) {
      case "inHouse":
        this.bounceInHouse(dt);
        return null;
      case "leavingHouse":
        return this.moveOutOfHouse(dt, ctx);
      default:
        if (this.mode === "eyes" && this.enteringHouse) {
          return this.moveIntoHouse(dt);
        }
        this.moveOnGrid(dt, ctx);
        return null;
    }
  }

  // ---- House behaviours ------------------------------------------------------

  private bounceInHouse(dt: number): void {
    const speed = BASE_SPEED_PX_S * GHOST_SPEED.house * dt;
    this.y += this.dir === "down" ? speed : -speed;
    if (this.y >= this.homeY + BOUNCE_AMPLITUDE) {
      this.y = this.homeY + BOUNCE_AMPLITUDE;
      this.dir = "up";
    } else if (this.y <= this.homeY - BOUNCE_AMPLITUDE) {
      this.y = this.homeY - BOUNCE_AMPLITUDE;
      this.dir = "down";
    }
  }

  private moveOutOfHouse(dt: number, ctx: GhostContext): GhostMode | null {
    const step = BASE_SPEED_PX_S * GHOST_SPEED.house * dt;
    // 1) Align on the house exit column.
    if (Math.abs(this.x - HOUSE_CENTER_X) > 0.5) {
      const sign = this.x < HOUSE_CENTER_X ? 1 : -1;
      this.dir = sign > 0 ? "right" : "left";
      this.x += sign * Math.min(step, Math.abs(this.x - HOUSE_CENTER_X));
      return null;
    }
    this.x = HOUSE_CENTER_X;
    // 2) Rise through the door to just above it.
    if (this.y > GHOST_DOOR_OUTSIDE.y) {
      this.dir = "up";
      this.y = Math.max(GHOST_DOOR_OUTSIDE.y, this.y - step);
      return null;
    }
    // 3) Out: join the current global mode heading left (arcade).
    this.y = GHOST_DOOR_OUTSIDE.y;
    this.mode = ctx.globalMode;
    this.dir = "left";
    this.lastDecision = null;
    return this.mode;
  }

  private moveIntoHouse(dt: number): GhostMode | null {
    const step = BASE_SPEED_PX_S * GHOST_SPEED.eyes * dt;
    if (Math.abs(this.x - HOUSE_CENTER_X) > 0.5) {
      const sign = this.x < HOUSE_CENTER_X ? 1 : -1;
      this.dir = sign > 0 ? "right" : "left";
      this.x += sign * Math.min(step, Math.abs(this.x - HOUSE_CENTER_X));
      return null;
    }
    this.x = HOUSE_CENTER_X;
    if (this.y < GHOST_HOUSE_CENTER.y) {
      this.dir = "down";
      this.y = Math.min(GHOST_HOUSE_CENTER.y, this.y + step);
      return null;
    }
    // Revived: immediately head back out.
    this.y = GHOST_HOUSE_CENTER.y;
    this.enteringHouse = false;
    this.mode = "leavingHouse";
    return this.mode;
  }

  // ---- Grid movement -----------------------------------------------------------

  private speedFraction(ctx: GhostContext): number {
    if (this.mode === "eyes") return GHOST_SPEED.eyes;
    if (isTunnel(this.tileX, this.tileY)) return GHOST_SPEED.tunnel;
    if (this.isFrightened) return GHOST_SPEED.frightened;
    if (this.name === "blinky" && ctx.clydeOut) {
      const threshold = getLevelSpec(ctx.level).elroyDots;
      if (ctx.dotsRemaining <= threshold / 2) return GHOST_SPEED.elroy2;
      if (ctx.dotsRemaining <= threshold) return GHOST_SPEED.elroy1;
    }
    return GHOST_SPEED.normal;
  }

  private moveOnGrid(dt: number, ctx: GhostContext): void {
    let remaining = BASE_SPEED_PX_S * this.speedFraction(ctx) * dt;

    for (let guard = 0; guard < 4 && remaining > 1e-9; guard++) {
      const horizontal = this.dir === "left" || this.dir === "right";
      const sign = this.dir === "right" || this.dir === "down" ? 1 : -1;
      const tx = this.tileX;
      const ty = this.tileY;
      const center = horizontal ? tileCenterX(tx) : tileCenterY(ty);
      const pos = horizontal ? this.x : this.y;
      const distToCenter = (center - pos) * sign;

      const alreadyDecidedHere =
        this.lastDecision !== null &&
        this.lastDecision.col === tx &&
        this.lastDecision.row === ty;

      if (!alreadyDecidedHere && distToCenter >= 0 && distToCenter <= remaining) {
        // Land exactly on the center, decide, continue with the leftover.
        if (horizontal) this.x = center;
        else this.y = center;
        remaining -= distToCenter;
        this.decideAt(tx, ty, ctx);
      } else {
        if (horizontal) this.x += sign * remaining;
        else this.y += sign * remaining;
        remaining = 0;
      }
    }

    // Tunnel wrap.
    if (this.x < WRAP_MIN) this.x += WRAP_SPAN;
    else if (this.x > WRAP_MAX) this.x -= WRAP_SPAN;

    // Eyes reaching the tile above the door start descending into the house.
    if (
      this.mode === "eyes" &&
      !this.enteringHouse &&
      this.tileY === 11 &&
      (this.tileX === 13 || this.tileX === 14) &&
      Math.abs(this.y - GHOST_DOOR_OUTSIDE.y) < 1
    ) {
      this.enteringHouse = true;
    }
  }

  private decideAt(col: number, row: number, ctx: GhostContext): void {
    this.lastDecision = { col, row };
    const eyes = this.mode === "eyes";
    const frightened = this.isFrightened;

    const exits: Direction[] = [];
    for (const d of DIRECTION_PRIORITY) {
      if (d === OPPOSITE[this.dir]) continue; // never reverse by choice
      if (d === "up" && !frightened && !eyes && isNoUpTurnTile(col, row)) continue;
      const n = neighbour(col, row, d);
      if (isGhostWalkable(n.col, n.row, eyes)) exits.push(d);
    }

    if (exits.length === 0) {
      this.dir = OPPOSITE[this.dir]; // dead end: reverse is forced
      return;
    }

    if (frightened) {
      this.dir = ctx.rng.pick(exits);
      return;
    }

    const target = this.computeTarget(ctx);
    this.lastTarget = target;
    let best: Direction = exits[0];
    let bestDist = Infinity;
    for (const d of exits) {
      const n = neighbour(col, row, d);
      const dx = n.col - target.col;
      const dy = n.row - target.row;
      const dist = dx * dx + dy * dy;
      if (dist < bestDist) {
        bestDist = dist;
        best = d; // DIRECTION_PRIORITY order makes ties resolve up>left>down>right
      }
    }
    this.dir = best;
  }

  private computeTarget(ctx: GhostContext): TileCoord {
    if (this.mode === "eyes") {
      return { col: 13, row: 11 }; // just above the door
    }

    const scatterCorner = SCATTER_TARGETS[this.name];

    // Cruise Elroy chases even during scatter.
    const elroyActive =
      this.name === "blinky" &&
      ctx.clydeOut &&
      ctx.dotsRemaining <= getLevelSpec(ctx.level).elroyDots;

    if (this.mode === "scatter" && !elroyActive) {
      return scatterCorner;
    }

    const pac = ctx.pacTile;
    const v = DIR_VECTORS[ctx.pacDir];

    switch (this.name) {
      case "blinky":
        return { col: pac.col, row: pac.row };
      case "pinky": {
        // 4 ahead — with the original overflow bug: "up" also shifts 4 left.
        const col = pac.col + v.x * 4 + (ctx.pacDir === "up" ? -4 : 0);
        const row = pac.row + v.y * 4;
        return { col, row };
      }
      case "inky": {
        // Pivot 2 ahead of Pac-Man (up-bug: 2 up + 2 left), then mirror Blinky.
        const pivotCol = pac.col + v.x * 2 + (ctx.pacDir === "up" ? -2 : 0);
        const pivotRow = pac.row + v.y * 2;
        return {
          col: pivotCol * 2 - ctx.blinkyTile.col,
          row: pivotRow * 2 - ctx.blinkyTile.row,
        };
      }
      case "clyde": {
        const dx = this.tileX - pac.col;
        const dy = this.tileY - pac.row;
        return dx * dx + dy * dy > 64
          ? { col: pac.col, row: pac.row }
          : scatterCorner;
      }
    }
  }

  snapshot(): GhostSnapshot {
    return {
      name: this.name,
      mode: this.mode,
      tileX: this.tileX,
      tileY: this.tileY,
      pixelX: this.x,
      pixelY: this.y,
      dir: this.dir,
      target: { ...this.lastTarget },
    };
  }
}
