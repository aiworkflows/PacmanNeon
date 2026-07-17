// The single integration boundary between the headless simulation and the
// Phaser presentation layer. It owns the GameSimulation instance, wires
// localStorage-backed high-score persistence, forwards input, and re-exposes
// the snapshot + typed event subscription. Scenes touch ONLY this module (never
// the sim directly), keeping all game rules on one side of the wall.

import { GameSimulation } from "../systems/simulation";
import type { GameEventMap, GameEventName } from "../systems/events";
import type {
  Direction,
  GameSnapshot,
  HighScoreStorage,
} from "../systems/types";

const HS_KEY = "neon-protocol.highscore";

/** localStorage high-score store; degrades to in-memory if storage is blocked. */
class LocalHighScore implements HighScoreStorage {
  private cache = 0;
  constructor() {
    try {
      const v = window.localStorage.getItem(HS_KEY);
      if (v) this.cache = parseInt(v, 10) || 0;
    } catch {
      /* private mode / disabled storage */
    }
  }
  get(): number {
    return this.cache;
  }
  set(value: number): void {
    this.cache = value;
    try {
      window.localStorage.setItem(HS_KEY, String(value));
    } catch {
      /* ignore */
    }
  }
}

/** Logical playfield is 224x248; the world renders at this integer multiple. */
export const WORLD_SCALE = 3;
export const LOGICAL_W = 224;
export const LOGICAL_H = 248;
export const VIEW_W = LOGICAL_W * WORLD_SCALE; // 672
export const VIEW_H = LOGICAL_H * WORLD_SCALE; // 744

export class SimBridge {
  private readonly sim: GameSimulation;

  constructor() {
    this.sim = new GameSimulation({ storage: new LocalHighScore() });
  }

  on<E extends GameEventName>(
    event: E,
    cb: (payload: GameEventMap[E]) => void,
  ): () => void {
    return this.sim.on(event, cb);
  }

  off<E extends GameEventName>(
    event: E,
    cb: (payload: GameEventMap[E]) => void,
  ): void {
    this.sim.off(event, cb);
  }

  getSnapshot(): GameSnapshot {
    return this.sim.getSnapshot();
  }

  setDesiredDirection(dir: Direction): void {
    this.sim.setDesiredDirection(dir);
  }

  startGame(): void {
    this.sim.startGame();
  }

  ackDeath(): void {
    this.sim.ackDeath();
  }

  /** Advance wall-clock ms; the sim internally steps fixed 1/60s ticks. */
  update(dtMs: number): void {
    this.sim.update(dtMs);
  }
}
