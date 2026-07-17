// Phase-2 entry point: boots Phaser, constructs the shared singletons (the sim
// bridge, DOM HUD, and synth audio), stashes them in the game registry for the
// scenes, and starts the Boot -> Attract -> Game flow. WebGL preferred (for the
// post-FX bloom/glow), pixel-art off, FIT + CENTER scaling of the 224x248
// playfield rendered at an integer 3x.

import Phaser from "phaser";
import { COL } from "./fx/palette";
import { GameAudio } from "./fx/audio";
import { Hud } from "./ui/hud";
import { AttractScene } from "./scenes/AttractScene";
import { BootScene } from "./scenes/BootScene";
import { GameScene } from "./scenes/GameScene";
import { SimBridge, VIEW_H, VIEW_W } from "./scenes/simBridge";

const bridge = new SimBridge();
const audio = new GameAudio();
const hudRoot = document.getElementById("hud");
if (!hudRoot) throw new Error("missing #hud element");
const hud = new Hud(hudRoot);

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: "game",
  width: VIEW_W,
  height: VIEW_H,
  backgroundColor: COL.space,
  pixelArt: false,
  antialias: true,
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
  },
  scene: [BootScene, AttractScene, GameScene],
});

// Shared singletons, available to every scene via this.registry.get(...).
game.registry.set("bridge", bridge);
game.registry.set("hud", hud);
game.registry.set("audio", audio);

// Resume the AudioContext on the very first user gesture (autoplay policy).
const resumeOnce = () => {
  audio.resume();
  window.removeEventListener("pointerdown", resumeOnce);
  window.removeEventListener("keydown", resumeOnce);
};
window.addEventListener("pointerdown", resumeOnce);
window.addEventListener("keydown", resumeOnce);

// Debug handles for automated verification (harmless in production).
(window as unknown as Record<string, unknown>).__game = game;
(window as unknown as Record<string, unknown>).__bridge = bridge;
