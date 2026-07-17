// Bonus fruit: appears below the ghost house at 70 and 170 dots eaten,
// stays for a randomized 9-10 seconds, worth the level's fruit value.

import {
  FRUIT_DURATION_RANGE,
  FRUIT_TRIGGER_DOTS,
  getLevelSpec,
} from "../data/levels";
import { FRUIT_POSITION, FRUIT_TILE } from "../data/maze";
import type { EventEmitter } from "./events";
import type { Rng } from "./rng";
import type { FruitSnapshot, FruitType } from "./types";

export class FruitController {
  private type: FruitType = "cherry";
  private points = 100;
  private active = false;
  private remaining = 0;
  private spawnedCount = 0;

  constructor(
    private readonly events: EventEmitter,
    private readonly rng: Rng,
  ) {}

  startLevel(level: number): void {
    const spec = getLevelSpec(level);
    this.type = spec.fruit;
    this.points = spec.fruitPoints;
    this.active = false;
    this.remaining = 0;
    this.spawnedCount = 0;
  }

  /** Despawn silently (life lost / level end). */
  clear(): void {
    this.active = false;
    this.remaining = 0;
  }

  /** Called whenever a dot is eaten; spawns at the 70/170 milestones. */
  onDotEaten(totalDotsEaten: number): void {
    if (this.spawnedCount >= FRUIT_TRIGGER_DOTS.length) return;
    if (totalDotsEaten !== FRUIT_TRIGGER_DOTS[this.spawnedCount]) return;
    this.spawnedCount += 1;
    this.active = true;
    const [min, max] = FRUIT_DURATION_RANGE;
    this.remaining = min + this.rng.next() * (max - min);
    this.events.emit("fruitSpawned", {
      type: this.type,
      col: FRUIT_TILE.col,
      row: FRUIT_TILE.row,
      points: this.points,
    });
  }

  tick(dt: number): void {
    if (!this.active) return;
    this.remaining -= dt;
    if (this.remaining <= 0) {
      this.active = false;
      this.remaining = 0;
      this.events.emit("fruitExpired", { type: this.type });
    }
  }

  /**
   * Attempt to eat: fruit straddles cols 13/14 on row 17, so either tile
   * counts. Returns points scored, or 0.
   */
  tryEat(pacTileX: number, pacTileY: number): number {
    if (!this.active) return 0;
    if (pacTileY !== FRUIT_TILE.row) return 0;
    if (pacTileX !== FRUIT_TILE.col && pacTileX !== FRUIT_TILE.col + 1) return 0;
    this.active = false;
    this.remaining = 0;
    this.events.emit("fruitEaten", { type: this.type, points: this.points });
    return this.points;
  }

  snapshot(): FruitSnapshot {
    return {
      type: this.active ? this.type : null,
      active: this.active,
      x: FRUIT_POSITION.x,
      y: FRUIT_POSITION.y,
      points: this.points,
    };
  }
}
