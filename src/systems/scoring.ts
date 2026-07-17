// Score, high score (injectable persistence) and the one-time extra life.

import { EXTRA_LIFE_SCORE } from "../data/levels";
import type { EventEmitter } from "./events";
import type { HighScoreStorage } from "./types";

/** Default storage: in-memory only. Presentation can inject localStorage. */
export class MemoryHighScoreStorage implements HighScoreStorage {
  private value = 0;
  get(): number {
    return this.value;
  }
  set(value: number): void {
    this.value = value;
  }
}

export class Scoring {
  private scoreValue = 0;
  private extraLifeAwarded = false;

  constructor(
    private readonly events: EventEmitter,
    private readonly storage: HighScoreStorage,
    /** Called when the extra-life threshold is crossed (sim increments lives). */
    private readonly onExtraLife: () => void,
  ) {}

  get score(): number {
    return this.scoreValue;
  }

  get highScore(): number {
    return Math.max(this.storage.get(), this.scoreValue);
  }

  add(points: number): void {
    if (points <= 0) return;
    this.scoreValue += points;
    if (this.scoreValue > this.storage.get()) {
      this.storage.set(this.scoreValue);
    }
    this.events.emit("scoreChanged", { score: this.scoreValue, delta: points });
    if (!this.extraLifeAwarded && this.scoreValue >= EXTRA_LIFE_SCORE) {
      this.extraLifeAwarded = true;
      this.onExtraLife();
    }
  }

  /** New game: score resets; high score persists. */
  reset(): void {
    this.scoreValue = 0;
    this.extraLifeAwarded = false;
  }
}
