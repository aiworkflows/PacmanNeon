// AttractScene: the neon title / attract mode. Shows the game title, a pulsing
// "press to start" prompt, the ghost roster (name + arcade nickname), controls,
// and the persisted high score. Any start key (Enter/Space/click) resumes audio
// and hands off to the GameScene.

import Phaser from "phaser";
import { COL, ghostColor, hex } from "../fx/palette";
import { NeonBackground } from "../fx/background";
import { GameAudio } from "../fx/audio";
import { Hud } from "../ui/hud";
import { SimBridge, VIEW_W, VIEW_H } from "./simBridge";

const ROSTER: readonly { name: string; nick: string }[] = [
  { name: "BLINKY", nick: '"SHADOW"' },
  { name: "PINKY", nick: '"SPEEDY"' },
  { name: "INKY", nick: '"BASHFUL"' },
  { name: "CLYDE", nick: '"POKEY"' },
];

export class AttractScene extends Phaser.Scene {
  private bg!: NeonBackground;
  private prompt!: Phaser.GameObjects.Text;
  private tt = 0;

  constructor() {
    super("attract");
  }

  create(): void {
    const bridge = this.registry.get("bridge") as SimBridge;
    const hud = this.registry.get("hud") as Hud;
    hud.setVisible(false);

    this.cameras.main.setBackgroundColor(COL.space);
    this.bg = new NeonBackground(this, VIEW_W, VIEW_H, 90);
    if (this.cameras.main.postFX) {
      this.cameras.main.postFX.addBloom(0xffffff, 1, 1, 1.1, 1.0, 6);
    }

    const cx = VIEW_W / 2;

    const t1 = this.add
      .text(cx, 132, "PAC-MAN", {
        fontFamily: '"Segoe UI", system-ui, sans-serif',
        fontSize: "64px",
        fontStyle: "800",
        color: hex(COL.pacman),
      })
      .setOrigin(0.5)
      .setLetterSpacing(10);
    t1.setShadow(0, 0, hex(COL.pacman), 24, true, true);

    const t2 = this.add
      .text(cx, 196, "NEON PROTOCOL", {
        fontFamily: '"Segoe UI", system-ui, sans-serif',
        fontSize: "30px",
        fontStyle: "700",
        color: hex(COL.hudCyan),
      })
      .setOrigin(0.5)
      .setLetterSpacing(14);
    t2.setShadow(0, 0, hex(COL.hudCyan), 18, true, true);

    // Roster
    const startY = 300;
    ROSTER.forEach((r, i) => {
      const y = startY + i * 58;
      const color = ghostColor(r.name.toLowerCase());
      this.add.image(cx - 150, y, `ghostIcon-${r.name.toLowerCase()}`).setScale(1);
      const nm = this.add
        .text(cx - 118, y, `- ${r.name}`, {
          fontFamily: '"Segoe UI", system-ui, sans-serif',
          fontSize: "22px",
          fontStyle: "700",
          color: hex(color),
        })
        .setOrigin(0, 0.5)
        .setLetterSpacing(4);
      nm.setShadow(0, 0, hex(color), 12, true, true);
      this.add
        .text(cx + 96, y, r.nick, {
          fontFamily: '"Segoe UI", system-ui, sans-serif',
          fontSize: "18px",
          color: hex(color),
        })
        .setOrigin(0, 0.5)
        .setAlpha(0.85)
        .setLetterSpacing(3);
    });

    // Prompt
    this.prompt = this.add
      .text(cx, 566, "PRESS  ENTER  /  SPACE", {
        fontFamily: '"Segoe UI", system-ui, sans-serif',
        fontSize: "24px",
        fontStyle: "700",
        color: "#ffffff",
      })
      .setOrigin(0.5)
      .setLetterSpacing(8);
    this.prompt.setShadow(0, 0, hex(COL.hudMagenta), 20, true, true);

    // Controls + high score
    this.add
      .text(cx, 626, "ARROWS / WASD  MOVE      P  PAUSE      M  MUTE", {
        fontFamily: '"Segoe UI", system-ui, sans-serif',
        fontSize: "13px",
        color: hex(COL.hudCyan),
      })
      .setOrigin(0.5)
      .setAlpha(0.7)
      .setLetterSpacing(3);

    const hs = bridge.getSnapshot().highScore;
    this.add
      .text(cx, 678, `HIGH SCORE   ${hs}`, {
        fontFamily: '"Segoe UI", system-ui, sans-serif',
        fontSize: "16px",
        fontStyle: "700",
        color: hex(COL.hudGold),
      })
      .setOrigin(0.5)
      .setLetterSpacing(4)
      .setShadow(0, 0, hex(COL.hudGold), 12, true, true);

    // Input
    const start = () => this.begin();
    this.input.keyboard?.on("keydown-ENTER", start);
    this.input.keyboard?.on("keydown-SPACE", start);
    this.input.on("pointerdown", start);
  }

  private begin(): void {
    const audio = this.registry.get("audio") as GameAudio;
    audio.resume();
    audio.startup();
    this.cameras.main.fadeOut(180, 0, 0, 0);
    this.cameras.main.once("camerafadeoutcomplete", () => {
      this.bg.destroy();
      this.scene.start("game");
    });
  }

  update(_time: number, dtMs: number): void {
    this.bg.update(dtMs, VIEW_H);
    this.tt += dtMs / 1000;
    this.prompt.setAlpha(0.35 + 0.65 * (0.5 + 0.5 * Math.sin(this.tt * 3)));
  }
}
