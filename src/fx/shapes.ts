// Pure Canvas2D procedural art. No Phaser, no DOM-tree access (only takes a
// CanvasRenderingContext2D). Shared by BootScene (baked into Phaser textures)
// and the DOM HUD (drawn into tiny <canvas> icons) so the fruit and Pac-Man
// icons are pixel-identical everywhere. Everything is drawn centered in a
// `size` x `size` box with a soft neon glow.

import type { FruitType } from "../systems/types";
import { COL, hex, rgba } from "./palette";

function glow(ctx: CanvasRenderingContext2D, color: number, blur: number): void {
  ctx.shadowColor = rgba(color, 0.9);
  ctx.shadowBlur = blur;
}
function noGlow(ctx: CanvasRenderingContext2D): void {
  ctx.shadowColor = "transparent";
  ctx.shadowBlur = 0;
}

/** Radial energy glow disc, used as a reusable additive halo texture. */
export function drawGlowDisc(
  ctx: CanvasRenderingContext2D,
  size: number,
  color: number,
): void {
  const r = size / 2;
  const g = ctx.createRadialGradient(r, r, 0, r, r, r);
  g.addColorStop(0, rgba(color, 1));
  g.addColorStop(0.35, rgba(color, 0.55));
  g.addColorStop(1, rgba(color, 0));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
}

/** A single soft round mote (pellet/particle) — white-hot core, colored halo. */
export function drawMote(
  ctx: CanvasRenderingContext2D,
  size: number,
  color: number,
): void {
  const r = size / 2;
  const g = ctx.createRadialGradient(r, r, 0, r, r, r);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.4, rgba(color, 0.95));
  g.addColorStop(1, rgba(color, 0));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
}

/** Perspective/tron grid tile (tileable) — faint neon lines on transparent. */
export function drawGridTile(
  ctx: CanvasRenderingContext2D,
  size: number,
  color: number,
): void {
  ctx.clearRect(0, 0, size, size);
  ctx.strokeStyle = rgba(color, 0.5);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0.5, 0);
  ctx.lineTo(0.5, size);
  ctx.moveTo(0, 0.5);
  ctx.lineTo(size, 0.5);
  ctx.stroke();
}

/** Small twinkling star sprite. */
export function drawStar(ctx: CanvasRenderingContext2D, size: number): void {
  const r = size / 2;
  const g = ctx.createRadialGradient(r, r, 0, r, r, r);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.5, "rgba(200,225,255,0.6)");
  g.addColorStop(1, "rgba(140,180,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
}

// ---- Pac-Man icon (for HUD lives) -------------------------------------------

export function drawPacIcon(
  ctx: CanvasRenderingContext2D,
  size: number,
  color = COL.pacman,
): void {
  const c = size / 2;
  const r = size * 0.42;
  ctx.save();
  glow(ctx, color, size * 0.4);
  ctx.fillStyle = hex(color);
  ctx.beginPath();
  ctx.moveTo(c, c);
  ctx.arc(c, c, r, 0.28 * Math.PI, 1.72 * Math.PI, false);
  ctx.closePath();
  ctx.fill();
  // hot core
  noGlow(ctx);
  ctx.fillStyle = rgba(COL.pacmanHot, 0.5);
  ctx.beginPath();
  ctx.arc(c, c, r * 0.6, 0.3 * Math.PI, 1.7 * Math.PI, false);
  ctx.fill();
  ctx.restore();
}

// ---- Fruit icons -------------------------------------------------------------
// Each drawn centered in `size` box, scaled from a nominal design. Recognizable
// silhouettes in neon.

function stem(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  dx: number,
  dy: number,
  w: number,
  color = 0x8bd36b,
): void {
  ctx.strokeStyle = hex(color);
  ctx.lineWidth = w;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.quadraticCurveTo(x + dx * 0.4, y + dy, x + dx, y + dy);
  ctx.stroke();
}

function berry(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  color: number,
): void {
  glow(ctx, color, r * 1.4);
  const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.1, x, y, r);
  g.addColorStop(0, "rgba(255,255,255,0.95)");
  g.addColorStop(0.4, hex(color));
  g.addColorStop(1, hex(color));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  noGlow(ctx);
}

export function drawFruit(
  ctx: CanvasRenderingContext2D,
  type: FruitType,
  size: number,
): void {
  const u = size / 16; // design unit
  ctx.save();
  ctx.lineJoin = "round";
  switch (type) {
    case "cherry": {
      stem(ctx, 8 * u, 3 * u, 3 * u, -1 * u, 1.3 * u);
      stem(ctx, 8 * u, 3 * u, -1 * u, 2 * u, 1.3 * u);
      berry(ctx, 6 * u, 11 * u, 3 * u, COL.blinky);
      berry(ctx, 11 * u, 10 * u, 3 * u, COL.blinky);
      break;
    }
    case "strawberry": {
      glow(ctx, 0xff3b6b, 5 * u);
      ctx.fillStyle = hex(0xff3b6b);
      ctx.beginPath();
      ctx.moveTo(8 * u, 14 * u);
      ctx.quadraticCurveTo(2 * u, 10 * u, 4 * u, 6 * u);
      ctx.quadraticCurveTo(8 * u, 3 * u, 12 * u, 6 * u);
      ctx.quadraticCurveTo(14 * u, 10 * u, 8 * u, 14 * u);
      ctx.fill();
      noGlow(ctx);
      // seeds
      ctx.fillStyle = rgba(COL.pacmanHot, 0.9);
      for (const [sx, sy] of [
        [6, 8],
        [9, 8],
        [7.5, 10.5],
        [5, 10],
        [10.5, 10],
      ] as const) {
        ctx.beginPath();
        ctx.arc(sx * u, sy * u, 0.5 * u, 0, Math.PI * 2);
        ctx.fill();
      }
      // leafy crown
      ctx.fillStyle = hex(0x8bd36b);
      ctx.beginPath();
      ctx.moveTo(8 * u, 3 * u);
      ctx.lineTo(5 * u, 5.5 * u);
      ctx.lineTo(8 * u, 5 * u);
      ctx.lineTo(11 * u, 5.5 * u);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case "orange": {
      berry(ctx, 8 * u, 9 * u, 5 * u, 0xff9a2b);
      stem(ctx, 8 * u, 4.5 * u, 0.2 * u, -1.5 * u, 1.2 * u);
      ctx.fillStyle = hex(0x8bd36b);
      ctx.beginPath();
      ctx.ellipse(9.5 * u, 4 * u, 2 * u, 1 * u, -0.5, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case "apple": {
      berry(ctx, 8 * u, 9 * u, 5 * u, 0xff4b57);
      stem(ctx, 8 * u, 4.5 * u, 0.3 * u, -1.6 * u, 1.1 * u, 0x9a6b3b);
      break;
    }
    case "melon": {
      berry(ctx, 8 * u, 9 * u, 5.2 * u, 0x5cff8a);
      ctx.strokeStyle = rgba(0x0a3a1f, 0.8);
      ctx.lineWidth = 0.9 * u;
      for (let i = -2; i <= 2; i++) {
        ctx.beginPath();
        ctx.moveTo(8 * u + i * 1.6 * u, 4.2 * u);
        ctx.quadraticCurveTo(
          8 * u + i * 2.4 * u,
          9 * u,
          8 * u + i * 1.6 * u,
          13.8 * u,
        );
        ctx.stroke();
      }
      break;
    }
    case "galaxian": {
      // stylized flagship / arrow
      glow(ctx, COL.inky, 5 * u);
      ctx.fillStyle = hex(COL.inky);
      ctx.beginPath();
      ctx.moveTo(8 * u, 2.5 * u);
      ctx.lineTo(13 * u, 12 * u);
      ctx.lineTo(8 * u, 9.5 * u);
      ctx.lineTo(3 * u, 12 * u);
      ctx.closePath();
      ctx.fill();
      noGlow(ctx);
      ctx.fillStyle = hex(COL.pacmanHot);
      ctx.beginPath();
      ctx.moveTo(8 * u, 5 * u);
      ctx.lineTo(9.5 * u, 9 * u);
      ctx.lineTo(6.5 * u, 9 * u);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case "bell": {
      glow(ctx, COL.hudGold, 5 * u);
      ctx.fillStyle = hex(COL.hudGold);
      ctx.beginPath();
      ctx.moveTo(4 * u, 12 * u);
      ctx.quadraticCurveTo(4 * u, 4 * u, 8 * u, 4 * u);
      ctx.quadraticCurveTo(12 * u, 4 * u, 12 * u, 12 * u);
      ctx.closePath();
      ctx.fill();
      noGlow(ctx);
      ctx.fillStyle = hex(0xfff2b0);
      ctx.fillRect(4 * u, 12 * u, 8 * u, 1.4 * u);
      ctx.beginPath();
      ctx.arc(8 * u, 14 * u, 1.1 * u, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case "key": {
      glow(ctx, COL.hudCyan, 5 * u);
      ctx.strokeStyle = hex(COL.hudCyan);
      ctx.lineWidth = 1.6 * u;
      ctx.beginPath();
      ctx.arc(8 * u, 5 * u, 2.6 * u, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(8 * u, 7.6 * u);
      ctx.lineTo(8 * u, 13.5 * u);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(8 * u, 11 * u);
      ctx.lineTo(10.5 * u, 11 * u);
      ctx.moveTo(8 * u, 12.6 * u);
      ctx.lineTo(10 * u, 12.6 * u);
      ctx.stroke();
      noGlow(ctx);
      break;
    }
  }
  ctx.restore();
}

/** Small holographic ghost icon (for attract roster / HUD flourishes). */
export function drawGhostIcon(
  ctx: CanvasRenderingContext2D,
  size: number,
  color: number,
): void {
  const u = size / 16;
  ctx.save();
  glow(ctx, color, 4 * u);
  ctx.fillStyle = rgba(color, 0.92);
  ctx.beginPath();
  ctx.arc(8 * u, 7 * u, 5 * u, Math.PI, 0);
  ctx.lineTo(13 * u, 13 * u);
  // wavy skirt
  const feet = 4;
  const w = (10 * u) / feet;
  for (let i = 0; i < feet; i++) {
    const x = 13 * u - i * w;
    ctx.lineTo(x - w / 2, 11.5 * u);
    ctx.lineTo(x - w, 13 * u);
  }
  ctx.closePath();
  ctx.fill();
  noGlow(ctx);
  // eyes
  ctx.fillStyle = hex(COL.eyeWhite);
  ctx.beginPath();
  ctx.arc(6 * u, 7 * u, 1.5 * u, 0, Math.PI * 2);
  ctx.arc(10 * u, 7 * u, 1.5 * u, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = hex(COL.eyePupil);
  ctx.beginPath();
  ctx.arc(6.6 * u, 7 * u, 0.8 * u, 0, Math.PI * 2);
  ctx.arc(10.6 * u, 7 * u, 0.8 * u, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}
