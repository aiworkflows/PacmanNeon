// GameSimulation: fixed-timestep (1/60s) headless Pac-Man. Composes maze,
// Pac-Man, ghosts, modes, fruit and scoring; owns the game state machine and
// emits every event the presentation layer needs. Zero rendering concerns.

import {
  GHOST_COMBO_SCORES,
  PELLET_FREEZE_TICKS,
  PELLET_SCORE,
  POWER_PELLET_FREEZE_TICKS,
  POWER_PELLET_SCORE,
  STARTING_LIVES,
  getLevelSpec,
} from "../data/levels";
import { TOTAL_DOTS, createPelletMap } from "../data/maze";
import { EventEmitter, type GameEventMap, type GameEventName } from "./events";
import { FruitController } from "./fruit";
import { Ghost } from "./ghosts";
import type { GhostContext } from "./ghosts";
import { ModeController } from "./modes";
import { Pacman } from "./pacman";
import { Rng } from "./rng";
import { MemoryHighScoreStorage, Scoring } from "./scoring";
import type {
  Direction,
  GameSnapshot,
  GameState,
  GhostName,
  HighScoreStorage,
} from "./types";
import { GHOST_NAMES } from "./types";

const TICK_S = 1 / 60;
/** Cap on simulated time per update() call, to avoid spiral-of-death. */
const MAX_ACCUMULATED_S = 0.25;

const READY_SECONDS = 2;
const DEATH_PAUSE_SECONDS = 2.5;
const LEVEL_COMPLETE_PAUSE_SECONDS = 2;
/** Everything but returning eyes freezes briefly when a ghost is eaten. */
const GHOST_EATEN_PAUSE_TICKS = 60;

export interface SimulationOptions {
  /** RNG seed for frightened-ghost movement + fruit duration (deterministic replays). */
  seed?: number;
  /** High score persistence; defaults to in-memory. */
  storage?: HighScoreStorage;
  /** First level to play (default 1). */
  startLevel?: number;
}

export class GameSimulation {
  private readonly events = new EventEmitter();
  private readonly rng: Rng;
  private readonly storage: HighScoreStorage;
  private readonly scoring: Scoring;
  private readonly modes = new ModeController(this.events);
  private readonly fruitCtl: FruitController;
  private readonly pacman = new Pacman();
  private readonly ghosts: readonly Ghost[];

  private pelletMap: number[][] = createPelletMap();
  private dotsEaten = 0;
  private levelNum: number;
  private livesCount = STARTING_LIVES;
  private gameState: GameState = "attract";
  private accumulator = 0;
  private stateTimer = 0;
  private ghostEatenPauseTicks = 0;
  private combo = 0;
  private noDotTimer = 0;
  private lifeIndex = 0;
  private readonly startLevel: number;

  constructor(options: SimulationOptions = {}) {
    this.rng = new Rng(options.seed ?? 0xc0ffee);
    this.storage = options.storage ?? new MemoryHighScoreStorage();
    this.startLevel = Math.max(1, options.startLevel ?? 1);
    this.levelNum = this.startLevel;
    this.scoring = new Scoring(this.events, this.storage, () => {
      this.livesCount += 1;
      this.events.emit("extraLife", { lives: this.livesCount });
    });
    this.fruitCtl = new FruitController(this.events, this.rng);
    this.ghosts = GHOST_NAMES.map((name) => new Ghost(name));
  }

  // ---- Public API --------------------------------------------------------------

  on<E extends GameEventName>(event: E, cb: (payload: GameEventMap[E]) => void): () => void {
    return this.events.on(event, cb);
  }

  off<E extends GameEventName>(event: E, cb: (payload: GameEventMap[E]) => void): void {
    this.events.off(event, cb);
  }

  get state(): GameState {
    return this.gameState;
  }

  get level(): number {
    return this.levelNum;
  }

  get lives(): number {
    return this.livesCount;
  }

  get score(): number {
    return this.scoring.score;
  }

  /** Queue Pac-Man's next direction (applies at the next legal opportunity). */
  setDesiredDirection(dir: Direction): void {
    this.pacman.setDesiredDirection(dir);
  }

  /** Start a new game from attract or gameOver. */
  startGame(): void {
    if (this.gameState !== "attract" && this.gameState !== "gameOver") return;
    this.scoring.reset();
    this.livesCount = STARTING_LIVES;
    this.levelNum = this.startLevel;
    this.lifeIndex = 0;
    this.accumulator = 0;
    this.beginLevel();
  }

  /** Presentation finished the death animation; advance immediately. */
  ackDeath(): void {
    if (this.gameState !== "dying") return;
    this.finishDeath();
  }

  /** Advance the simulation by wall-clock dtMs, stepping fixed 1/60s ticks. */
  update(dtMs: number): void {
    this.accumulator = Math.min(this.accumulator + dtMs / 1000, MAX_ACCUMULATED_S);
    while (this.accumulator >= TICK_S) {
      this.accumulator -= TICK_S;
      this.stepTick();
    }
  }

  // ---- State machine -------------------------------------------------------------

  private stepTick(): void {
    switch (this.gameState) {
      case "attract":
      case "gameOver":
        return;
      case "ready":
        this.stateTimer -= TICK_S;
        if (this.stateTimer <= 0) {
          this.gameState = "playing";
          this.events.emit("readyEnded", { level: this.levelNum });
        }
        return;
      case "dying":
        this.stateTimer -= TICK_S;
        if (this.stateTimer <= 0) this.finishDeath();
        return;
      case "levelComplete":
        this.stateTimer -= TICK_S;
        if (this.stateTimer <= 0) {
          this.levelNum += 1;
          this.beginLevel();
        }
        return;
      case "playing":
        this.playTick();
        return;
    }
  }

  private beginLevel(): void {
    this.pelletMap = createPelletMap();
    this.dotsEaten = 0;
    this.combo = 0;
    this.noDotTimer = 0;
    this.ghostEatenPauseTicks = 0;
    this.modes.startLevel(this.levelNum);
    this.fruitCtl.startLevel(this.levelNum);
    this.pacman.startLevel(this.levelNum);
    for (const g of this.ghosts) {
      g.dotCounter = 0;
      g.resetPosition(this.modes.globalMode);
    }
    this.events.emit("levelStarted", { level: this.levelNum });
    this.enterReady();
  }

  private enterReady(): void {
    this.gameState = "ready";
    this.stateTimer = READY_SECONDS;
    this.events.emit("readyStarted", { level: this.levelNum, life: this.lifeIndex });
  }

  private finishDeath(): void {
    if (this.livesCount > 0) {
      this.lifeIndex += 1;
      // Arcade behaviour: the scatter/chase schedule restarts after a death.
      this.modes.startLevel(this.levelNum);
      this.pacman.resetPosition();
      for (const g of this.ghosts) g.resetPosition(this.modes.globalMode);
      this.combo = 0;
      this.noDotTimer = 0;
      this.ghostEatenPauseTicks = 0;
      this.enterReady();
    } else {
      this.gameState = "gameOver";
      this.events.emit("gameOver", { score: this.scoring.score });
    }
  }

  // ---- Core play tick -------------------------------------------------------------

  private playTick(): void {
    // Ghost-eaten freeze: only returning eyes keep moving.
    if (this.ghostEatenPauseTicks > 0) {
      this.ghostEatenPauseTicks -= 1;
      const ctx = this.ghostContext();
      for (const g of this.ghosts) {
        if (g.mode === "eyes") this.tickGhost(g, ctx);
      }
      return;
    }

    const { modeFlipped, frightEnded } = this.modes.tick(TICK_S);
    if (modeFlipped) this.applyGlobalModeFlip();
    if (frightEnded) this.endFright();
    this.applyFlashing();

    this.releaseHousedGhosts();

    this.pacman.tick(TICK_S, this.modes.frightened);
    this.eatAtPacmanTile();

    const ctx = this.ghostContext();
    for (const g of this.ghosts) this.tickGhost(g, ctx);

    this.fruitCtl.tick(TICK_S);
    const fruitPoints = this.fruitCtl.tryEat(this.pacman.tileX, this.pacman.tileY);
    if (fruitPoints > 0) this.scoring.add(fruitPoints);

    this.checkCollisions();
    if (this.gameState !== "playing") return;

    if (TOTAL_DOTS - this.dotsEaten <= 0) {
      this.gameState = "levelComplete";
      this.stateTimer = LEVEL_COMPLETE_PAUSE_SECONDS;
      this.fruitCtl.clear();
      this.modes.clearFright();
      this.events.emit("levelCleared", { level: this.levelNum });
    }
  }

  private tickGhost(g: Ghost, ctx: GhostContext): void {
    const transition = g.tick(TICK_S, ctx);
    if (transition !== null) {
      this.events.emit("ghostStateChanged", { name: g.name, mode: transition });
    }
  }

  private ghostContext(): GhostContext {
    const blinky = this.ghosts[0];
    const clyde = this.ghosts[3];
    return {
      globalMode: this.modes.globalMode,
      level: this.levelNum,
      pacTile: { col: this.pacman.tileX, row: this.pacman.tileY },
      pacDir: this.pacman.dir,
      blinkyTile: { col: blinky.tileX, row: blinky.tileY },
      dotsRemaining: TOTAL_DOTS - this.dotsEaten,
      clydeOut: clyde.mode !== "inHouse" && clyde.mode !== "leavingHouse",
      rng: this.rng,
    };
  }

  private applyGlobalModeFlip(): void {
    const mode = this.modes.globalMode;
    for (const g of this.ghosts) {
      if (g.mode === "scatter" || g.mode === "chase") {
        g.reverse();
        if (g.mode !== mode) {
          g.mode = mode;
          this.events.emit("ghostStateChanged", { name: g.name, mode });
        }
      }
    }
  }

  private endFright(): void {
    const mode = this.modes.globalMode;
    this.combo = 0;
    for (const g of this.ghosts) {
      if (g.isFrightened) {
        g.mode = mode;
        this.events.emit("ghostStateChanged", { name: g.name, mode });
      }
    }
  }

  private applyFlashing(): void {
    if (!this.modes.flashing) return;
    for (const g of this.ghosts) {
      if (g.mode === "frightened") {
        g.mode = "frightenedFlashing";
        this.events.emit("ghostStateChanged", {
          name: g.name,
          mode: "frightenedFlashing",
        });
      }
    }
  }

  // ---- Pellets & power pellets ---------------------------------------------------

  private eatAtPacmanTile(): void {
    const col = this.pacman.tileX;
    const row = this.pacman.tileY;
    const cell = this.pelletMap[row]?.[col] ?? 0;
    if (cell === 0) return;

    this.pelletMap[row][col] = 0;
    this.dotsEaten += 1;
    this.noDotTimer = 0;
    this.creditHousedGhostDot();
    this.fruitCtl.onDotEaten(this.dotsEaten);

    if (cell === 1) {
      this.pacman.freezeTicks = PELLET_FREEZE_TICKS;
      this.scoring.add(PELLET_SCORE);
      this.events.emit("pelletEaten", { col, row, score: PELLET_SCORE });
    } else {
      this.pacman.freezeTicks = POWER_PELLET_FREEZE_TICKS;
      this.scoring.add(POWER_PELLET_SCORE);
      this.events.emit("powerPelletEaten", { col, row, score: POWER_PELLET_SCORE });
      this.combo = 0;
      const frightStarted = this.modes.startFright();
      for (const g of this.ghosts) {
        if (g.mode === "scatter" || g.mode === "chase" || g.isFrightened) {
          g.reverse();
          if (frightStarted && g.mode !== "frightened") {
            g.mode = "frightened";
            this.events.emit("ghostStateChanged", { name: g.name, mode: "frightened" });
          }
        }
      }
    }
  }

  // ---- Ghost house release --------------------------------------------------------

  /** Housed ghosts leave in fixed priority order: Pinky, then Inky, then Clyde. */
  private housedInPriorityOrder(): Ghost[] {
    const order: GhostName[] = ["pinky", "inky", "clyde"];
    return order
      .map((n) => this.ghosts.find((g) => g.name === n) as Ghost)
      .filter((g) => g.mode === "inHouse");
  }

  private dotLimitFor(name: GhostName): number {
    const limits = getLevelSpec(this.levelNum).houseDotLimits;
    if (name === "pinky") return limits.pinky;
    if (name === "inky") return limits.inky;
    if (name === "clyde") return limits.clyde;
    return 0;
  }

  private creditHousedGhostDot(): void {
    const housed = this.housedInPriorityOrder();
    if (housed.length > 0) housed[0].dotCounter += 1;
  }

  private releaseHousedGhosts(): void {
    const housed = this.housedInPriorityOrder();
    if (housed.length === 0) {
      this.noDotTimer = 0;
      return;
    }
    const preferred = housed[0];

    if (preferred.dotCounter >= this.dotLimitFor(preferred.name)) {
      this.release(preferred);
      return;
    }

    this.noDotTimer += TICK_S;
    if (this.noDotTimer >= getLevelSpec(this.levelNum).noDotReleaseSeconds) {
      this.noDotTimer = 0;
      this.release(preferred);
    }
  }

  private release(g: Ghost): void {
    g.releaseFromHouse();
    this.events.emit("ghostStateChanged", { name: g.name, mode: "leavingHouse" });
  }

  // ---- Collisions ------------------------------------------------------------------

  private checkCollisions(): void {
    const px = this.pacman.tileX;
    const py = this.pacman.tileY;
    for (const g of this.ghosts) {
      if (g.tileX !== px || g.tileY !== py) continue;

      if (g.isFrightened) {
        const comboIndex = Math.min(this.combo, GHOST_COMBO_SCORES.length - 1);
        const points = GHOST_COMBO_SCORES[comboIndex];
        this.combo += 1;
        this.scoring.add(points);
        g.becomeEyes();
        this.events.emit("ghostEaten", { name: g.name, comboIndex, score: points });
        this.events.emit("ghostStateChanged", { name: g.name, mode: "eyes" });
        this.ghostEatenPauseTicks = GHOST_EATEN_PAUSE_TICKS;
      } else if (g.isDeadly) {
        this.livesCount -= 1;
        this.gameState = "dying";
        this.stateTimer = DEATH_PAUSE_SECONDS;
        this.modes.clearFright();
        this.fruitCtl.clear();
        this.events.emit("pacmanDied", { livesRemaining: this.livesCount });
        return;
      }
    }
  }

  // ---- Snapshot ---------------------------------------------------------------------

  /** Read-only view of the full game state; the renderer polls this each frame. */
  getSnapshot(): GameSnapshot {
    return {
      state: this.gameState,
      level: this.levelNum,
      score: this.scoring.score,
      highScore: this.scoring.highScore,
      lives: this.livesCount,
      pacman: this.pacman.snapshot(this.modes.frightened),
      ghosts: this.ghosts.map((g) => g.snapshot()),
      pelletsRemaining: TOTAL_DOTS - this.dotsEaten,
      pelletMap: this.pelletMap.map((r) => [...r]),
      fruit: this.fruitCtl.snapshot(),
      ghostCombo: this.combo,
      frightenedRemaining: this.modes.frightenedRemaining,
      globalMode: this.modes.globalMode,
    };
  }
}
