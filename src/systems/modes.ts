// Global scatter/chase schedule plus the frightened overlay timer.
// The schedule clock PAUSES while frightened is active (arcade behaviour).

import { getLevelSpec } from "../data/levels";
import type { EventEmitter } from "./events";
import type { GlobalMode } from "./types";

/** Renderer flash cadence approximation: one flash ≈ 0.4s of the tail. */
const FLASH_PERIOD_S = 0.4;

export class ModeController {
  private schedule: readonly number[] = [];
  private phaseIndex = 0;
  private phaseElapsed = 0;
  private frightSeconds = 0;
  private frightFlashes = 0;
  private frightRemaining = 0;

  constructor(private readonly events: EventEmitter) {}

  /** (Re)configure for a level and restart the schedule. */
  startLevel(level: number): void {
    const spec = getLevelSpec(level);
    this.schedule = spec.modeSchedule;
    this.frightSeconds = spec.frightSeconds;
    this.frightFlashes = spec.frightFlashes;
    this.phaseIndex = 0;
    this.phaseElapsed = 0;
    this.frightRemaining = 0;
  }

  /** Even schedule indices are scatter; odd are chase; past the end = chase forever. */
  get globalMode(): GlobalMode {
    if (this.phaseIndex >= this.schedule.length) return "chase";
    return this.phaseIndex % 2 === 0 ? "scatter" : "chase";
  }

  get frightened(): boolean {
    return this.frightRemaining > 0;
  }

  get frightenedRemaining(): number {
    return this.frightRemaining;
  }

  /** True during the tail of frightened when ghosts should flash. */
  get flashing(): boolean {
    return (
      this.frightened &&
      this.frightFlashes > 0 &&
      this.frightRemaining <= this.frightFlashes * FLASH_PERIOD_S
    );
  }

  /**
   * Trigger frightened mode (power pellet). Returns true if a frightened
   * period actually starts (false on late levels where duration is 0 —
   * ghosts still reverse, but never turn blue).
   */
  startFright(): boolean {
    if (this.frightSeconds <= 0) return false;
    this.frightRemaining = this.frightSeconds;
    this.events.emit("modeChanged", { mode: "frightened" });
    return true;
  }

  /** Clear frightened early (e.g. life lost / level reset). */
  clearFright(): void {
    this.frightRemaining = 0;
  }

  /**
   * Advance timers by dt seconds. Returns flags the simulation acts on:
   * - modeFlipped: scatter<->chase boundary crossed (ghosts must reverse)
   * - frightEnded: frightened just expired (ghosts return to globalMode)
   */
  tick(dt: number): { modeFlipped: boolean; frightEnded: boolean } {
    if (this.frightRemaining > 0) {
      this.frightRemaining = Math.max(0, this.frightRemaining - dt);
      if (this.frightRemaining === 0) {
        this.events.emit("modeChanged", { mode: this.globalMode });
        return { modeFlipped: false, frightEnded: true };
      }
      return { modeFlipped: false, frightEnded: false }; // schedule paused
    }

    if (this.phaseIndex >= this.schedule.length) {
      return { modeFlipped: false, frightEnded: false }; // chase forever
    }

    this.phaseElapsed += dt;
    let flipped = false;
    while (
      this.phaseIndex < this.schedule.length &&
      this.phaseElapsed >= this.schedule[this.phaseIndex]
    ) {
      this.phaseElapsed -= this.schedule[this.phaseIndex];
      this.phaseIndex += 1;
      flipped = true;
    }
    if (flipped) {
      this.events.emit("modeChanged", { mode: this.globalMode });
    }
    return { modeFlipped: flipped, frightEnded: false };
  }
}
