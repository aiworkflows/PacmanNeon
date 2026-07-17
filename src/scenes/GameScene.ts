// GameScene: the neon world. A THIN adapter — it holds no game rules. Each frame
// it advances the sim (via SimBridge), polls the snapshot, and re-skins it:
// procedural Pac-Man/ghost graphics, glowing pellets, fruit, particle FX and
// camera post-processing. All gameplay events drive audio + one-shot effects.

import Phaser from "phaser";
import { NeonBackground } from "../fx/background";
import { GameAudio } from "../fx/audio";
import { COL, ghostColor, hex } from "../fx/palette";
import { TOTAL_DOTS } from "../data/maze";
import { Hud } from "../ui/hud";
import {
  SimBridge,
  VIEW_H,
  VIEW_W,
  WORLD_SCALE as S,
} from "./simBridge";
import type {
  Direction,
  FruitType,
  GameSnapshot,
  GhostSnapshot,
} from "../systems/types";

const DIR_ANGLE: Record<Direction, number> = {
  right: 0,
  down: Math.PI / 2,
  left: Math.PI,
  up: -Math.PI / 2,
};
const DIR_DXY: Record<Direction, [number, number]> = {
  right: [1, 0],
  left: [-1, 0],
  up: [0, -1],
  down: [0, 1],
};

const PAC_R = 10; // device px
const GHOST_R = 9;

export class GameScene extends Phaser.Scene {
  private bridge!: SimBridge;
  private hud!: Hud;
  private audio!: GameAudio;
  private bg!: NeonBackground;

  private mazeImg!: Phaser.GameObjects.Image;
  private hueOverlay!: Phaser.GameObjects.Rectangle;
  private bloom: Phaser.FX.Bloom | null = null;

  private pellets = new Map<number, Phaser.GameObjects.Image>();
  private powers = new Map<
    number,
    { mote: Phaser.GameObjects.Image; halo: Phaser.GameObjects.Image }
  >();

  private pacG!: Phaser.GameObjects.Graphics;
  private pacGlow!: Phaser.GameObjects.Image;
  private pacTrail!: Phaser.GameObjects.Particles.ParticleEmitter;
  private ghostG: Phaser.GameObjects.Graphics[] = [];
  private ghostGlow: Phaser.GameObjects.Image[] = [];

  private fruitImg!: Phaser.GameObjects.Image;
  private fruitGlow!: Phaser.GameObjects.Image;

  private sparks!: Phaser.GameObjects.Particles.ParticleEmitter;

  private tSec = 0;
  private chomp = 0;
  private paused = false;
  private dying = false;
  private frightOn = false;
  private freezeMs = 0;
  private wasActiveFruit = false;
  private offs: (() => void)[] = [];
  private prevLives = -1;
  private prevLevel = -1;
  private fruitHistory: FruitType[] = [];

  constructor() {
    super("game");
  }

  create(): void {
    // Phaser reuses this Scene instance across scene.start(), so explicitly
    // reset all mutable presentation state (class-field initializers only run
    // once, at construction).
    this.pellets = new Map();
    this.powers = new Map();
    this.ghostG = [];
    this.ghostGlow = [];
    this.offs = [];
    this.tSec = 0;
    this.chomp = 0;
    this.paused = false;
    this.dying = false;
    this.frightOn = false;
    this.freezeMs = 0;
    this.wasActiveFruit = false;
    this.prevLives = -1;
    this.prevLevel = -1;
    this.fruitHistory = [];

    this.bridge = this.registry.get("bridge") as SimBridge;
    this.hud = this.registry.get("hud") as Hud;
    this.audio = this.registry.get("audio") as GameAudio;

    this.cameras.main.setBackgroundColor(COL.space);
    this.cameras.main.fadeIn(220, 0, 0, 0);
    this.bg = new NeonBackground(this, VIEW_W, VIEW_H, 60);

    this.mazeImg = this.add.image(0, 0, "maze").setOrigin(0, 0).setDepth(0);
    if (this.mazeImg.postFX) {
      this.mazeImg.postFX.addGlow(COL.wall, 0.6, 0, false, 0.1, 8);
    }

    this.hueOverlay = this.add
      .rectangle(0, 0, VIEW_W, VIEW_H, COL.fright, 0.14)
      .setOrigin(0, 0)
      .setDepth(15)
      .setBlendMode(Phaser.BlendModes.SCREEN)
      .setVisible(false);

    // Pac-Man
    this.pacGlow = this.add
      .image(0, 0, "glow")
      .setDepth(9)
      .setTint(COL.pacman)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setScale(0.55);
    this.pacG = this.add.graphics().setDepth(11);
    this.pacTrail = this.add.particles(0, 0, "spark", {
      lifespan: 320,
      speed: { min: 0, max: 12 },
      scale: { start: 0.5, end: 0 },
      alpha: { start: 0.7, end: 0 },
      tint: COL.pacman,
      frequency: 45,
      blendMode: "ADD",
      emitting: false,
    });
    this.pacTrail.setDepth(10);

    // Ghosts
    for (let i = 0; i < 4; i++) {
      const glow = this.add
        .image(0, 0, "glow")
        .setDepth(7)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setScale(0.5)
        .setVisible(false);
      const g = this.add.graphics().setDepth(8);
      this.ghostGlow.push(glow);
      this.ghostG.push(g);
    }

    // Fruit
    this.fruitGlow = this.add
      .image(0, 0, "glow")
      .setDepth(5)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setTint(COL.hudGold)
      .setVisible(false);
    this.fruitImg = this.add.image(0, 0, "fruit-cherry").setDepth(6).setVisible(false);

    // Shared spark burst emitter (explode on demand)
    this.sparks = this.add.particles(0, 0, "spark", {
      lifespan: 420,
      speed: { min: 20, max: 90 },
      scale: { start: 0.6, end: 0 },
      alpha: { start: 0.9, end: 0 },
      blendMode: "ADD",
      emitting: false,
    });
    this.sparks.setDepth(13);

    if (this.cameras.main.postFX) {
      this.bloom = this.cameras.main.postFX.addBloom(0xffffff, 1, 1, 1.05, 0.9, 5);
    }

    this.wireEvents();
    this.wireInput();
    this.hud.setVisible(true);

    // Unsubscribe sim listeners when the scene shuts down (the bridge/sim are
    // singletons that outlive this scene) to avoid duplicate handlers on replay.
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      for (const off of this.offs) off();
      this.offs = [];
    });

    // Kick off the run: fires levelStarted (rebuilds dots) + readyStarted.
    this.bridge.startGame();
    this.syncHud(this.bridge.getSnapshot());
  }

  // ---- Static dot layer -------------------------------------------------------

  private buildDots(): void {
    for (const p of this.pellets.values()) p.destroy();
    for (const p of this.powers.values()) {
      p.mote.destroy();
      p.halo.destroy();
    }
    this.pellets.clear();
    this.powers.clear();

    const snap = this.bridge.getSnapshot();
    const map = snap.pelletMap;
    for (let r = 0; r < map.length; r++) {
      for (let c = 0; c < map[r].length; c++) {
        const v = map[r][c];
        if (v === 0) continue;
        const dx = (c * 8 + 4) * S;
        const dy = (r * 8 + 4) * S;
        const key = r * 100 + c;
        if (v === 1) {
          const img = this.add
            .image(dx, dy, "pelletMote")
            .setDepth(5)
            .setScale(0.8)
            .setBlendMode(Phaser.BlendModes.ADD);
          this.pellets.set(key, img);
        } else {
          const halo = this.add
            .image(dx, dy, "glow")
            .setDepth(4)
            .setTint(COL.powerGlow)
            .setBlendMode(Phaser.BlendModes.ADD)
            .setScale(0.5);
          const mote = this.add
            .image(dx, dy, "powerMote")
            .setDepth(5)
            .setBlendMode(Phaser.BlendModes.ADD);
          this.powers.set(key, { mote, halo });
        }
      }
    }
  }

  // ---- Events -----------------------------------------------------------------

  private wireEvents(): void {
    const b = this.bridge;
    const sub = (off: () => void): void => {
      this.offs.push(off);
    };
    sub(b.on("scoreChanged", ({ score }) => this.hud.setScore(score)));
    sub(
      b.on("pelletEaten", ({ col, row }) => {
        this.audio.waka();
        this.sparks.explode(3, (col * 8 + 4) * S, (row * 8 + 4) * S);
      }),
    );
    sub(
      b.on("powerPelletEaten", ({ col, row }) => {
        this.audio.powerPellet();
        this.onPowerPellet((col * 8 + 4) * S, (row * 8 + 4) * S);
      }),
    );
    sub(
      b.on("ghostEaten", ({ comboIndex, score }) => {
        this.audio.ghostEaten(comboIndex);
        this.onGhostEaten(score);
      }),
    );
    sub(
      b.on("fruitEaten", ({ type, points }) => {
        this.audio.fruit();
        const f = this.bridge.getSnapshot().fruit;
        this.popup(`${points}`, f.x * S, f.y * S, COL.hudGold);
        this.fruitHistory.push(type);
        this.hud.setFruitHistory(this.fruitHistory);
      }),
    );
    sub(b.on("fruitSpawned", () => this.audio.fruit()));
    sub(b.on("extraLife", () => this.audio.extraLife()));
    sub(b.on("pacmanDied", () => this.startDeath()));
    sub(b.on("levelCleared", () => this.startLevelClear()));
    sub(b.on("levelStarted", () => this.onLevelStarted()));
    sub(
      b.on("readyStarted", ({ life }) => {
        this.dying = false;
        this.pacGlow.setScale(0.55);
        this.hud.showOverlay(life === 0 ? "READY" : "READY!", "", "gold");
      }),
    );
    sub(b.on("readyEnded", () => this.hud.hideOverlay()));
    sub(
      b.on("gameOver", () => {
        this.dying = false;
        this.audio.stopLoops();
        this.audio.setFrightened(false);
        this.frightOn = false;
        this.hueOverlay.setVisible(false);
        this.hud.showOverlay("GAME OVER", "returning to attract", "mag");
        this.time.delayedCall(3200, () => this.toAttract());
      }),
    );
  }

  private onPowerPellet(dx: number, dy: number): void {
    this.spikeBloom(2.0, 320);
    this.cameras.main.zoomTo(1.05, 110, "Sine.easeInOut", false);
    this.time.delayedCall(140, () =>
      this.cameras.main.zoomTo(1.0, 260, "Sine.easeInOut", false),
    );
    // radial shockwave
    const ring = this.add
      .image(dx, dy, "glow")
      .setTint(COL.powerGlow)
      .setDepth(14)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setScale(0.3);
    this.tweens.add({
      targets: ring,
      scale: 6,
      alpha: { from: 0.9, to: 0 },
      duration: 520,
      ease: "Cubic.easeOut",
      onComplete: () => ring.destroy(),
    });
  }

  private onGhostEaten(score: number): void {
    this.freezeMs = 150; // hard freeze-frame
    this.spikeBloom(1.8, 260);
    const snap = this.bridge.getSnapshot();
    // The just-eaten ghost is the one now in "eyes" nearest Pac-Man; simplest is
    // to place the popup at Pac-Man's tile.
    const px = snap.pacman.pixelX * S;
    const py = snap.pacman.pixelY * S;
    this.popup(`${score}`, px, py, COL.inky);
    this.sparks.explode(22, px, py);
  }

  private popup(text: string, dx: number, dy: number, color: number): void {
    const t = this.add
      .text(dx, dy, text, {
        fontFamily: '"Segoe UI", system-ui, sans-serif',
        fontSize: "20px",
        fontStyle: "800",
        color: hex(color),
      })
      .setOrigin(0.5)
      .setDepth(20)
      .setLetterSpacing(2);
    t.setShadow(0, 0, hex(color), 12, true, true);
    this.tweens.add({
      targets: t,
      y: dy - 34,
      alpha: { from: 1, to: 0 },
      scale: { from: 1.15, to: 0.9 },
      duration: 780,
      ease: "Cubic.easeOut",
      onComplete: () => t.destroy(),
    });
  }

  private startDeath(): void {
    this.dying = true;
    this.audio.death();
    this.audio.stopLoops();
    this.audio.setFrightened(false);
    this.frightOn = false;
    this.hueOverlay.setVisible(false);
    this.pacTrail.stop();
    this.cameras.main.shake(520, 0.011);
    this.spikeBloom(2.4, 700);

    const snap = this.bridge.getSnapshot();
    const dx = snap.pacman.pixelX * S;
    const dy = snap.pacman.pixelY * S;
    const ring = this.add
      .image(dx, dy, "glow")
      .setTint(COL.pacman)
      .setDepth(16)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setScale(0.4);
    this.tweens.add({
      targets: ring,
      scale: 3.4,
      alpha: { from: 0.95, to: 0 },
      duration: 900,
      ease: "Cubic.easeOut",
      onComplete: () => ring.destroy(),
    });
    this.tweens.add({ targets: this.pacGlow, scale: 0, duration: 640 });
    this.sparks.explode(30, dx, dy);
    this.pacG.clear();
    this.time.delayedCall(1150, () => this.bridge.ackDeath());
  }

  private startLevelClear(): void {
    this.audio.stopLoops();
    this.audio.setFrightened(false);
    this.frightOn = false;
    this.hueOverlay.setVisible(false);
    this.spikeBloom(2.2, 900);
    const strobe = [COL.blinky, COL.inky, COL.pacman, COL.pinky, 0xffffff];
    let i = 0;
    this.time.addEvent({
      delay: 130,
      repeat: 9,
      callback: () => {
        this.mazeImg.setTint(strobe[i % strobe.length]);
        i++;
      },
    });
    this.tweens.add({
      targets: this.mazeImg,
      alpha: { from: 1, to: 0.12 },
      delay: 700,
      duration: 900,
      ease: "Sine.easeIn",
    });
  }

  private onLevelStarted(): void {
    this.mazeImg.clearTint();
    this.mazeImg.setAlpha(1);
    this.buildDots();
  }

  private spikeBloom(strength: number, duration: number): void {
    if (!this.bloom) return;
    this.tweens.killTweensOf(this.bloom);
    this.bloom.strength = strength;
    this.tweens.add({
      targets: this.bloom,
      strength: 0.9,
      duration,
      ease: "Cubic.easeOut",
    });
  }

  private toAttract(): void {
    this.audio.stopLoops();
    this.cameras.main.fadeOut(220, 0, 0, 0);
    this.cameras.main.once("camerafadeoutcomplete", () => {
      this.bg.destroy();
      this.scene.start("attract");
    });
  }

  // ---- Input ------------------------------------------------------------------

  private wireInput(): void {
    const kb = this.input.keyboard;
    if (!kb) return;
    const steer = (d: Direction) => () => this.bridge.setDesiredDirection(d);
    kb.on("keydown-UP", steer("up"));
    kb.on("keydown-DOWN", steer("down"));
    kb.on("keydown-LEFT", steer("left"));
    kb.on("keydown-RIGHT", steer("right"));
    kb.on("keydown-W", steer("up"));
    kb.on("keydown-S", steer("down"));
    kb.on("keydown-A", steer("left"));
    kb.on("keydown-D", steer("right"));
    kb.on("keydown-P", () => this.togglePause());
    kb.on("keydown-M", () => {
      const muted = this.audio.toggleMute();
      this.hud.setMuted(muted);
    });
  }

  private togglePause(): void {
    this.paused = !this.paused;
    this.hud.setPaused(this.paused);
    if (this.paused) {
      this.audio.stopLoops();
      this.hud.showOverlay("PAUSED", "press P to resume", "cyan");
    } else {
      const s = this.bridge.getSnapshot();
      if (s.state === "playing" || s.state === "ready") this.hud.hideOverlay();
    }
  }

  // ---- Frame ------------------------------------------------------------------

  update(_time: number, dtMs: number): void {
    const dt = Math.min(dtMs, 50);
    this.tSec += dt / 1000;
    this.bg.update(dt, VIEW_H);
    this.hud.update();

    if (!this.paused) {
      if (this.freezeMs > 0) {
        this.freezeMs -= dt;
      } else {
        this.bridge.update(dt);
      }
    }

    const snap = this.bridge.getSnapshot();
    this.syncHud(snap);
    this.renderDots(snap);
    this.renderFruit(snap);
    this.renderActors(snap);
    this.updateAudioLoops(snap);
  }

  private syncHud(snap: GameSnapshot): void {
    this.hud.setHighScore(snap.highScore);
    this.hud.setScore(snap.score);
    // Diff the DOM-rebuilding fields so we don't recreate canvases every frame.
    if (snap.level !== this.prevLevel) {
      this.prevLevel = snap.level;
      this.hud.setLevel(snap.level);
    }
    const lives = Math.max(0, snap.lives);
    if (lives !== this.prevLives) {
      this.prevLives = lives;
      this.hud.setLives(lives);
    }
  }

  private updateAudioLoops(snap: GameSnapshot): void {
    if (this.paused || this.dying) return;
    const frightened = snap.frightenedRemaining > 0;
    if (frightened && !this.frightOn) {
      this.frightOn = true;
      this.audio.setFrightened(true);
      this.hueOverlay.setVisible(true);
    } else if (!frightened && this.frightOn) {
      this.frightOn = false;
      this.audio.setFrightened(false);
      this.hueOverlay.setVisible(false);
    }
    const playing = snap.state === "playing";
    this.audio.updateSiren(
      snap.pelletsRemaining,
      TOTAL_DOTS,
      playing && !frightened,
    );
  }

  // ---- Rendering --------------------------------------------------------------

  private renderDots(snap: GameSnapshot): void {
    const pulse = 0.7 + 0.3 * Math.sin(this.tSec * 4);
    for (const [key, img] of this.pellets) {
      const r = Math.floor(key / 100);
      const c = key % 100;
      const alive = (snap.pelletMap[r]?.[c] ?? 0) === 1;
      if (!alive) {
        if (img.visible) img.setVisible(false);
        continue;
      }
      img.setAlpha(pulse);
    }
    const ppulse = 0.6 + 0.4 * Math.sin(this.tSec * 6);
    for (const [key, p] of this.powers) {
      const r = Math.floor(key / 100);
      const c = key % 100;
      const alive = (snap.pelletMap[r]?.[c] ?? 0) === 2;
      if (!alive) {
        if (p.mote.visible) {
          p.mote.setVisible(false);
          p.halo.setVisible(false);
        }
        continue;
      }
      p.mote.setScale(0.85 + 0.2 * ppulse).setRotation(this.tSec * 1.5);
      p.halo.setScale(0.6 + 0.35 * ppulse).setAlpha(0.5 + 0.4 * ppulse);
    }
  }

  private renderFruit(snap: GameSnapshot): void {
    const f = snap.fruit;
    if (f.active && f.type) {
      const dx = f.x * S;
      const dy = f.y * S;
      if (!this.wasActiveFruit) {
        this.fruitImg.setTexture(`fruit-${f.type as FruitType}`);
        this.wasActiveFruit = true;
      }
      const beacon = 0.6 + 0.4 * Math.sin(this.tSec * 4);
      this.fruitImg.setPosition(dx, dy).setVisible(true).setScale(0.9 + 0.12 * beacon);
      this.fruitGlow
        .setPosition(dx, dy)
        .setVisible(true)
        .setScale(0.6 + 0.25 * beacon)
        .setAlpha(0.4 + 0.4 * beacon);
    } else {
      if (this.wasActiveFruit) this.wasActiveFruit = false;
      this.fruitImg.setVisible(false);
      this.fruitGlow.setVisible(false);
    }
  }

  private renderActors(snap: GameSnapshot): void {
    // Pac-Man
    const p = snap.pacman;
    const dx = p.pixelX * S;
    const dy = p.pixelY * S;
    if (!this.dying) {
      if (p.moving) this.chomp += 0.35;
      const open = p.moving ? 0.02 + 0.24 * (0.5 + 0.5 * Math.sin(this.chomp)) : 0.06;
      const half = open * Math.PI;
      this.pacG.clear();
      this.pacG.fillStyle(COL.pacman, 1);
      this.pacG.slice(0, 0, PAC_R, half, Math.PI * 2 - half, false);
      this.pacG.fillPath();
      this.pacG.fillStyle(COL.pacmanHot, 0.5);
      this.pacG.slice(0, 0, PAC_R * 0.62, half, Math.PI * 2 - half, false);
      this.pacG.fillPath();
      this.pacG.setPosition(dx, dy).setRotation(DIR_ANGLE[p.dir]);
      this.pacGlow.setPosition(dx, dy);
      if (p.moving) {
        this.pacTrail.setPosition(dx, dy);
        if (!this.pacTrail.emitting) this.pacTrail.start();
      } else if (this.pacTrail.emitting) {
        this.pacTrail.stop();
      }
    }

    // Ghosts
    for (let i = 0; i < snap.ghosts.length; i++) {
      this.drawGhost(i, snap.ghosts[i]);
    }
  }

  private drawGhost(i: number, gh: GhostSnapshot): void {
    const g = this.ghostG[i];
    const glow = this.ghostGlow[i];
    const dx = gh.pixelX * S;
    const dy = gh.pixelY * S;
    g.clear();

    const eyesOnly = gh.mode === "eyes";
    const frightened =
      gh.mode === "frightened" || gh.mode === "frightenedFlashing";
    const flashing = gh.mode === "frightenedFlashing";

    let body = ghostColor(gh.name);
    let alpha = 0.82;
    if (frightened) {
      body = COL.fright;
      if (flashing) {
        // alternate indigo / white ~8Hz
        body = Math.sin(this.tSec * 26) > 0 ? COL.frightFlash : COL.fright;
      }
      alpha = 0.9;
    }

    // hologram flicker
    const flick = 0.86 + 0.14 * Math.sin(this.tSec * 30 + i);

    // jitter when frightened (static)
    let jx = 0;
    let jy = 0;
    if (frightened) {
      jx = (Math.random() - 0.5) * 1.6;
      jy = (Math.random() - 0.5) * 1.6;
    }

    if (!eyesOnly) {
      // glow
      glow
        .setVisible(true)
        .setPosition(dx, dy)
        .setTint(body)
        .setScale(0.5)
        .setAlpha(0.5 * flick);
      // body
      g.fillStyle(body, alpha * flick);
      this.ghostSilhouette(g, GHOST_R);
      // scanlines
      g.fillStyle(0x000010, 0.18);
      for (let sy = -GHOST_R + 2; sy < GHOST_R; sy += 3) {
        g.fillRect(-GHOST_R, sy, GHOST_R * 2, 0.8);
      }
    } else {
      glow.setVisible(true).setPosition(dx, dy).setTint(COL.eyeWhite).setScale(0.32).setAlpha(0.5);
    }

    // Face
    if (frightened) {
      // frightened face: two dot eyes + wavy mouth
      const ec = flashing && Math.sin(this.tSec * 26) > 0 ? COL.fright : COL.frightFlash;
      g.fillStyle(ec, 1);
      g.fillCircle(-3.2, -1.5, 1.6);
      g.fillCircle(3.2, -1.5, 1.6);
      g.lineStyle(1.4, ec, 1);
      g.beginPath();
      g.moveTo(-4.5, 3.4);
      for (let k = 0; k <= 6; k++) {
        const x = -4.5 + (k * 9) / 6;
        const y = 3.4 + (k % 2 === 0 ? 0 : -1.8);
        g.lineTo(x, y);
      }
      g.strokePath();
    } else {
      const [ex, ey] = DIR_DXY[gh.dir];
      // whites
      g.fillStyle(COL.eyeWhite, 1);
      g.fillCircle(-3.4, -2, 2.6);
      g.fillCircle(3.4, -2, 2.6);
      // pupils, look toward travel direction
      g.fillStyle(COL.eyePupil, 1);
      g.fillCircle(-3.4 + ex * 1.3, -2 + ey * 1.3, 1.4);
      g.fillCircle(3.4 + ex * 1.3, -2 + ey * 1.3, 1.4);
    }

    g.setPosition(dx + jx, dy + jy);
  }

  /** Classic dome + wavy skirt silhouette centered at (0,0), radius R. */
  private ghostSilhouette(g: Phaser.GameObjects.Graphics, R: number): void {
    g.beginPath();
    g.moveTo(-R, R);
    g.lineTo(-R, 0);
    g.arc(0, 0, R, Math.PI, Math.PI * 2, false);
    g.lineTo(R, R);
    // wavy skirt right -> left
    const feet = 3;
    const seg = (2 * R) / feet;
    const wob = Math.sin(this.tSec * 8) * 1.1;
    for (let k = 0; k < feet; k++) {
      const x = R - k * seg;
      g.lineTo(x - seg / 2, R - 3 - wob);
      g.lineTo(x - seg, R);
    }
    g.closePath();
    g.fillPath();
  }
}
