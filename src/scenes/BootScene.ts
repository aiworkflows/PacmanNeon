// BootScene: generates EVERY texture procedurally (no external asset files at
// all) — the baked neon maze, reusable glow/mote/star/grid/spark sprites, and
// the eight fruit icons — then hands off to the AttractScene.

import Phaser from "phaser";
import {
  MAZE_COLS,
  MAZE_ROWS,
  TILE_SIZE,
  tileAt,
} from "../data/maze";
import { COL, rgba } from "../fx/palette";
import {
  drawFruit,
  drawGhostIcon,
  drawGlowDisc,
  drawGridTile,
  drawMote,
  drawPacIcon,
  drawStar,
} from "../fx/shapes";
import { WORLD_SCALE, VIEW_W, VIEW_H } from "./simBridge";
import type { FruitType } from "../systems/types";
import { ghostColor } from "../fx/palette";

const FRUIT_TYPES: readonly FruitType[] = [
  "cherry",
  "strawberry",
  "orange",
  "apple",
  "melon",
  "galaxian",
  "bell",
  "key",
];

export class BootScene extends Phaser.Scene {
  constructor() {
    super("boot");
  }

  create(): void {
    this.makeCanvasTexture("glow", 96, 96, (ctx) =>
      drawGlowDisc(ctx, 96, 0xffffff),
    );
    this.makeCanvasTexture("pelletMote", 14, 14, (ctx) =>
      drawMote(ctx, 14, COL.pelletGlow),
    );
    this.makeCanvasTexture("powerMote", 30, 30, (ctx) =>
      drawMote(ctx, 30, COL.power),
    );
    this.makeCanvasTexture("spark", 16, 16, (ctx) => drawMote(ctx, 16, 0xffffff));
    this.makeCanvasTexture("star", 10, 10, (ctx) => drawStar(ctx, 10));
    this.makeCanvasTexture("grid", 48, 48, (ctx) =>
      drawGridTile(ctx, 48, COL.wall),
    );
    this.makeCanvasTexture("pacIcon", 28, 28, (ctx) => drawPacIcon(ctx, 28));

    for (const t of FRUIT_TYPES) {
      this.makeCanvasTexture(`fruit-${t}`, 48, 48, (ctx) =>
        drawFruit(ctx, t, 48),
      );
    }
    for (const name of ["blinky", "pinky", "inky", "clyde"]) {
      this.makeCanvasTexture(`ghostIcon-${name}`, 40, 40, (ctx) =>
        drawGhostIcon(ctx, 40, ghostColor(name)),
      );
    }

    this.bakeMaze();

    this.scene.start("attract");
  }

  private makeCanvasTexture(
    key: string,
    w: number,
    h: number,
    draw: (ctx: CanvasRenderingContext2D) => void,
  ): void {
    if (this.textures.exists(key)) this.textures.remove(key);
    const tex = this.textures.createCanvas(key, w, h);
    if (!tex) return;
    const ctx = tex.getContext();
    ctx.clearRect(0, 0, w, h);
    draw(ctx);
    tex.refresh();
  }

  /**
   * Bakes the maze once into a VIEW_W x VIEW_H canvas texture. Walls become dark
   * conduit bodies; every wall/corridor boundary is stroked as a glowing neon
   * line (round caps + canvas shadow = soft outer glow). Static across levels.
   */
  private bakeMaze(): void {
    const T = TILE_SIZE * WORLD_SCALE; // device px per tile (24)
    if (this.textures.exists("maze")) this.textures.remove("maze");
    const tex = this.textures.createCanvas("maze", VIEW_W, VIEW_H);
    if (!tex) return;
    const ctx = tex.getContext();
    ctx.clearRect(0, 0, VIEW_W, VIEW_H);

    // 1) Dark conduit bodies (merged, no per-cell rounding).
    ctx.fillStyle = rgba(0x0a1236, 0.85);
    for (let r = 0; r < MAZE_ROWS; r++) {
      for (let c = 0; c < MAZE_COLS; c++) {
        if (tileAt(c, r) === "wall") ctx.fillRect(c * T, r * T, T, T);
      }
    }

    // 2) Collect neon boundary segments (wall <-> open) into one path.
    const isWall = (c: number, r: number) => tileAt(c, r) === "wall";
    const isOpen = (c: number, r: number) => {
      const t = tileAt(c, r);
      return t !== "wall"; // door handled separately
    };
    const seg: [number, number, number, number][] = [];
    for (let r = 0; r < MAZE_ROWS; r++) {
      for (let c = 0; c < MAZE_COLS; c++) {
        if (!isOpen(c, r)) continue;
        const x0 = c * T,
          y0 = r * T;
        if (isWall(c, r - 1)) seg.push([x0, y0, x0 + T, y0]); // top
        if (isWall(c, r + 1)) seg.push([x0, y0 + T, x0 + T, y0 + T]); // bottom
        if (isWall(c - 1, r)) seg.push([x0, y0, x0, y0 + T]); // left
        if (isWall(c + 1, r)) seg.push([x0 + T, y0, x0 + T, y0 + T]); // right
      }
    }
    const strokeAll = (
      width: number,
      color: number,
      alpha: number,
      blur: number,
      glowColor: number,
    ) => {
      ctx.lineWidth = width;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.strokeStyle = rgba(color, alpha);
      ctx.shadowColor = rgba(glowColor, 0.9);
      ctx.shadowBlur = blur;
      ctx.beginPath();
      for (const [a, b, cc, d] of seg) {
        ctx.moveTo(a, b);
        ctx.lineTo(cc, d);
      }
      ctx.stroke();
    };
    // Layered strokes = glow. Wide soft violet, then crisp blue, then hot core.
    strokeAll(6, COL.wallGlow, 0.35, 14, COL.wallGlow);
    strokeAll(3, COL.wall, 0.9, 8, COL.wall);
    strokeAll(1.3, COL.wallHot, 1, 4, COL.wall);

    // 3) Ghost-house door: a bright pink gate line.
    ctx.shadowColor = rgba(COL.door, 0.9);
    ctx.shadowBlur = 10;
    ctx.strokeStyle = rgba(COL.door, 1);
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    for (let r = 0; r < MAZE_ROWS; r++) {
      for (let c = 0; c < MAZE_COLS; c++) {
        if (tileAt(c, r) !== "door") continue;
        const x0 = c * T,
          y0 = r * T + T / 2;
        ctx.beginPath();
        ctx.moveTo(x0 + 2, y0);
        ctx.lineTo(x0 + T - 2, y0);
        ctx.stroke();
      }
    }
    ctx.shadowBlur = 0;
    tex.refresh();
  }
}
