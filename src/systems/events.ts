// Typed, tiny synchronous event emitter. The presentation layer subscribes to
// these to drive animation, audio, and HUD updates.

import type {
  FruitType,
  GhostMode,
  GhostName,
  GlobalMode,
} from "./types";

export interface GameEventMap {
  pelletEaten: { col: number; row: number; score: number };
  powerPelletEaten: { col: number; row: number; score: number };
  ghostEaten: { name: GhostName; comboIndex: number; score: number };
  pacmanDied: { livesRemaining: number };
  fruitSpawned: { type: FruitType; col: number; row: number; points: number };
  fruitEaten: { type: FruitType; points: number };
  fruitExpired: { type: FruitType };
  levelCleared: { level: number };
  levelStarted: { level: number };
  gameOver: { score: number };
  extraLife: { lives: number };
  modeChanged: { mode: GlobalMode | "frightened" };
  ghostStateChanged: { name: GhostName; mode: GhostMode };
  scoreChanged: { score: number; delta: number };
  readyStarted: { level: number; life: number };
  readyEnded: { level: number };
}

export type GameEventName = keyof GameEventMap;

type Handler<E extends GameEventName> = (payload: GameEventMap[E]) => void;

/**
 * Internal storage type: every Handler<E> is assignable to it (parameter
 * contravariance), so no unsound casts are needed on the write path.
 */
type StoredHandler = (payload: never) => void;

export class EventEmitter {
  private handlers = new Map<GameEventName, Set<StoredHandler>>();

  on<E extends GameEventName>(event: E, cb: Handler<E>): () => void {
    let set = this.handlers.get(event);
    if (!set) {
      set = new Set<StoredHandler>();
      this.handlers.set(event, set);
    }
    set.add(cb);
    return () => this.off(event, cb);
  }

  off<E extends GameEventName>(event: E, cb: Handler<E>): void {
    this.handlers.get(event)?.delete(cb);
  }

  emit<E extends GameEventName>(event: E, payload: GameEventMap[E]): void {
    const set = this.handlers.get(event);
    if (!set) return;
    // Copy to tolerate unsubscribe-during-emit.
    for (const cb of [...set]) (cb as Handler<E>)(payload);
  }

  clear(): void {
    this.handlers.clear();
  }
}
