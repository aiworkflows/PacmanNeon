// Shared animated background: a deep-space starfield with parallax drift +
// twinkle, over a slow-scrolling perspective Tron grid. Very dark so gameplay
// pops. Used by both the AttractScene and GameScene. Requires the 'star' and
// 'grid' textures baked by BootScene.

import Phaser from "phaser";
import { COL } from "./palette";

interface Star {
  img: Phaser.GameObjects.Image;
  speed: number;
  tw: number; // twinkle phase
  twSpeed: number;
  base: number;
}

export class NeonBackground {
  private readonly scene: Phaser.Scene;
  private readonly gridFar: Phaser.GameObjects.TileSprite;
  private readonly gridNear: Phaser.GameObjects.TileSprite;
  private readonly stars: Star[] = [];
  private t = 0;

  constructor(scene: Phaser.Scene, w: number, h: number, starCount = 70) {
    this.scene = scene;

    this.gridFar = scene.add
      .tileSprite(0, 0, w, h, "grid")
      .setOrigin(0, 0)
      .setTileScale(1.6, 1.6)
      .setAlpha(0.06)
      .setTint(COL.wallGlow)
      .setDepth(-20);
    this.gridNear = scene.add
      .tileSprite(0, 0, w, h, "grid")
      .setOrigin(0, 0)
      .setTileScale(0.9, 0.9)
      .setAlpha(0.05)
      .setTint(COL.wall)
      .setDepth(-19);

    for (let i = 0; i < starCount; i++) {
      const s = 0.4 + Math.random() * 1.4;
      const img = scene.add
        .image(Math.random() * w, Math.random() * h, "star")
        .setScale(s)
        .setDepth(-18)
        .setTint(
          Math.random() < 0.3
            ? COL.hudCyan
            : Math.random() < 0.5
              ? COL.hudMagenta
              : 0xffffff,
        );
      this.stars.push({
        img,
        speed: 3 + s * 9,
        tw: Math.random() * Math.PI * 2,
        twSpeed: 0.5 + Math.random() * 1.6,
        base: 0.35 + Math.random() * 0.5,
      });
    }
  }

  update(dtMs: number, h: number): void {
    const dt = dtMs / 1000;
    this.t += dt;
    this.gridFar.tilePositionY -= dt * 6;
    this.gridFar.tilePositionX += dt * 2;
    this.gridNear.tilePositionY -= dt * 14;

    for (const st of this.stars) {
      st.img.y += st.speed * dt;
      if (st.img.y > h + 4) {
        st.img.y = -4;
        st.img.x = Math.random() * this.scene.scale.width;
      }
      st.tw += st.twSpeed * dt;
      st.img.setAlpha(st.base + Math.sin(st.tw) * 0.35);
    }
  }

  destroy(): void {
    this.gridFar.destroy();
    this.gridNear.destroy();
    for (const s of this.stars) s.img.destroy();
    this.stars.length = 0;
  }
}
