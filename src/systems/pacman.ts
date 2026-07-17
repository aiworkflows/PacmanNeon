// Pac-Man movement: tile+pixel hybrid on the 8px arcade grid.
// Position is the actor's center in pixels; the occupied tile is floor(px/8).
// Pre-turns/cornering: a queued perpendicular turn applies when within a small
// window of the tile center (the axis is snapped, which reproduces the
// arcade's cornering advantage).

import { BASE_SPEED_PX_S, getLevelSpec } from "../data/levels";
import {
  MAZE_COLS,
  PACMAN_START,
  TILE_SIZE,
  isWalkable,
  neighbour,
  pixelToTile,
  tileCenterX,
  tileCenterY,
} from "../data/maze";
import type { Direction, PacmanSnapshot } from "./types";
import { OPPOSITE } from "./types";

/** How close to a tile center (px) a queued perpendicular turn may apply. */
const CORNERING_WINDOW_PX = 4;

const WRAP_MIN = -TILE_SIZE;
const WRAP_MAX = MAZE_COLS * TILE_SIZE + TILE_SIZE;
const WRAP_SPAN = WRAP_MAX - WRAP_MIN;

export class Pacman {
  x = PACMAN_START.x;
  y = PACMAN_START.y;
  dir: Direction = "left";
  desired: Direction = "left";
  moving = false;
  /** Ticks Pac-Man stays frozen after eating (1 pellet / 3 power pellet). */
  freezeTicks = 0;

  private speedPct = 0.8;
  private frightSpeedPct = 0.9;

  startLevel(level: number): void {
    const spec = getLevelSpec(level);
    this.speedPct = spec.pacSpeed;
    this.frightSpeedPct = spec.pacFrightSpeed;
    this.resetPosition();
  }

  resetPosition(): void {
    this.x = PACMAN_START.x;
    this.y = PACMAN_START.y;
    this.dir = "left";
    this.desired = "left";
    this.moving = false;
    this.freezeTicks = 0;
  }

  setDesiredDirection(dir: Direction): void {
    this.desired = dir;
  }

  get tileX(): number {
    return pixelToTile(this.x);
  }

  get tileY(): number {
    return pixelToTile(this.y);
  }

  /** Current speed in px/s for the snapshot. */
  speedPxPerSec(energized: boolean): number {
    return BASE_SPEED_PX_S * (energized ? this.frightSpeedPct : this.speedPct);
  }

  /** Advance one fixed tick of dt seconds. */
  tick(dt: number, energized: boolean): void {
    if (this.freezeTicks > 0) {
      this.freezeTicks -= 1;
      return;
    }
    const dist = this.speedPxPerSec(energized) * dt;
    this.applyTurn();
    this.moveForward(dist);
    this.wrap();
  }

  /** Returns true if the queued direction was applied. */
  private applyTurn(): boolean {
    if (this.desired === this.dir) return false;

    // Reversal is always allowed, at any offset.
    if (this.desired === OPPOSITE[this.dir]) {
      this.dir = this.desired;
      return true;
    }

    // Perpendicular turn: next tile must be open and we must be near center
    // on the axis we are travelling along.
    const tx = this.tileX;
    const ty = this.tileY;
    const next = neighbour(tx, ty, this.desired);
    if (!isWalkable(next.col, next.row)) return false;

    const horizontal = this.dir === "left" || this.dir === "right";
    if (horizontal) {
      const cx = tileCenterX(tx);
      if (Math.abs(this.x - cx) > CORNERING_WINDOW_PX) return false;
      this.x = cx; // cornering snap
    } else {
      const cy = tileCenterY(ty);
      if (Math.abs(this.y - cy) > CORNERING_WINDOW_PX) return false;
      this.y = cy;
    }
    this.dir = this.desired;
    return true;
  }

  private moveForward(dist: number): void {
    const tx = this.tileX;
    const ty = this.tileY;
    const ahead = neighbour(tx, ty, this.dir);
    const horizontal = this.dir === "left" || this.dir === "right";
    const sign = this.dir === "right" || this.dir === "down" ? 1 : -1;
    const center = horizontal ? tileCenterX(tx) : tileCenterY(ty);
    const pos = horizontal ? this.x : this.y;

    let step = dist;
    let blocked = false;
    if (!isWalkable(ahead.col, ahead.row)) {
      // May only advance to the current tile's center.
      const room = (center - pos) * sign;
      if (room <= 0) {
        // Already at (or past) center against a wall: clamp and stop.
        if (horizontal) this.x = center;
        else this.y = center;
        this.moving = false;
        return;
      }
      step = Math.min(dist, room);
      blocked = step < dist;
    }

    if (horizontal) this.x += sign * step;
    else this.y += sign * step;
    this.moving = !blocked || step > 0;
    if (blocked) {
      // Landed exactly on the center this tick; next tick reports stopped.
      if (horizontal) this.x = center;
      else this.y = center;
    }
  }

  private wrap(): void {
    if (this.x < WRAP_MIN) this.x += WRAP_SPAN;
    else if (this.x > WRAP_MAX) this.x -= WRAP_SPAN;
  }

  snapshot(energized: boolean): PacmanSnapshot {
    return {
      tileX: this.tileX,
      tileY: this.tileY,
      pixelX: this.x,
      pixelY: this.y,
      dir: this.dir,
      moving: this.moving && this.freezeTicks === 0,
      speed: this.speedPxPerSec(energized),
    };
  }
}
