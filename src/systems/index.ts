// Public surface of the headless simulation. The presentation layer (phase 2)
// should import only from here and from src/data.

export { GameSimulation } from "./simulation";
export type { SimulationOptions } from "./simulation";
export { EventEmitter } from "./events";
export type { GameEventMap, GameEventName } from "./events";
export { MemoryHighScoreStorage } from "./scoring";
export { Rng } from "./rng";
export type {
  Direction,
  FruitSnapshot,
  FruitType,
  GameSnapshot,
  GameState,
  GhostMode,
  GhostName,
  GhostSnapshot,
  GlobalMode,
  HighScoreStorage,
  PacmanSnapshot,
  TileCoord,
  TileType,
} from "./types";
