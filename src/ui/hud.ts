// Futuristic DOM HUD, driven entirely from snapshots + events by the GameScene.
// Lives on top of the canvas in #hud (pointer-events: none). Self-contained:
// injects its own CSS, uses a system font stack styled with neon text-shadows,
// and draws its lives / fruit icons with the same procedural canvas art as the
// game so the shell reads as one piece. No external fonts or assets.

import { COL, hex } from "../fx/palette";
import { drawFruit, drawPacIcon } from "../fx/shapes";
import type { FruitType } from "../systems/types";

const CSS = `
#hud { position:absolute; inset:0; pointer-events:none; display:flex;
  flex-direction:column; justify-content:space-between;
  font-family: "Segoe UI", system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif;
  -webkit-font-smoothing:antialiased; overflow:hidden; }
#hud .bar { display:flex; align-items:center; justify-content:space-between;
  padding:14px clamp(12px,4vw,48px); gap:16px; }
#hud .col { display:flex; flex-direction:column; gap:3px; }
#hud .label { font-size:11px; letter-spacing:0.42em; text-transform:uppercase;
  color:${hex(COL.hudCyan)}; opacity:0.72; text-shadow:0 0 8px ${hex(COL.hudCyan)}66; }
#hud .value { font-size:clamp(18px,3.4vw,30px); font-weight:700; letter-spacing:0.14em;
  color:#fff; text-shadow:0 0 12px ${hex(COL.hudCyan)}, 0 0 26px ${hex(COL.hudCyan)}88;
  font-variant-numeric:tabular-nums; }
#hud .value.gold { text-shadow:0 0 12px ${hex(COL.hudGold)}, 0 0 26px ${hex(COL.hudGold)}88; }
#hud .value.mag { text-shadow:0 0 12px ${hex(COL.hudMagenta)}, 0 0 26px ${hex(COL.hudMagenta)}88; }
#hud .center { text-align:center; }
#hud .icons { display:flex; align-items:center; gap:8px; min-height:30px; }
#hud .icons canvas { filter:drop-shadow(0 0 6px rgba(255,255,255,0.35)); }
#hud .tag { display:flex; align-items:center; gap:10px; }
#hud .chip { font-size:10px; letter-spacing:0.3em; text-transform:uppercase;
  padding:4px 10px; border:1px solid ${hex(COL.hudMagenta)}66; border-radius:3px;
  color:${hex(COL.hudMagenta)}; opacity:0; transition:opacity .2s; text-shadow:0 0 8px ${hex(COL.hudMagenta)}; }
#hud .chip.on { opacity:0.9; }
#hud .overlay { position:absolute; inset:0; display:flex; align-items:center;
  justify-content:center; flex-direction:column; gap:14px; opacity:0;
  transition:opacity .25s; }
#hud .overlay.on { opacity:1; }
#hud .overlay .big { font-size:clamp(30px,7vw,64px); font-weight:800; letter-spacing:0.18em;
  text-transform:uppercase; }
#hud .overlay .sub { font-size:clamp(12px,2.4vw,18px); letter-spacing:0.34em;
  text-transform:uppercase; opacity:0.85; }
.hud-glow-gold { color:${hex(COL.hudGold)}; text-shadow:0 0 16px ${hex(COL.hudGold)}, 0 0 40px ${hex(COL.hudGold)}aa; }
.hud-glow-cyan { color:${hex(COL.hudCyan)}; text-shadow:0 0 16px ${hex(COL.hudCyan)}, 0 0 40px ${hex(COL.hudCyan)}aa; }
.hud-glow-mag  { color:${hex(COL.hudMagenta)}; text-shadow:0 0 16px ${hex(COL.hudMagenta)}, 0 0 40px ${hex(COL.hudMagenta)}aa; }
@keyframes hudPulse { 0%,100%{opacity:.35} 50%{opacity:1} }
#hud .pulse { animation:hudPulse 1.1s ease-in-out infinite; }
`;

function iconCanvas(
  size: number,
  draw: (ctx: CanvasRenderingContext2D) => void,
): HTMLCanvasElement {
  const cv = document.createElement("canvas");
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  cv.width = size * dpr;
  cv.height = size * dpr;
  cv.style.width = `${size}px`;
  cv.style.height = `${size}px`;
  const ctx = cv.getContext("2d");
  if (ctx) {
    ctx.scale(dpr, dpr);
    draw(ctx);
  }
  return cv;
}

export class Hud {
  private readonly root: HTMLElement;
  private readonly scoreEl: HTMLElement;
  private readonly highEl: HTMLElement;
  private readonly levelEl: HTMLElement;
  private readonly livesEl: HTMLElement;
  private readonly fruitEl: HTMLElement;
  private readonly overlay: HTMLElement;
  private readonly overlayBig: HTMLElement;
  private readonly overlaySub: HTMLElement;
  private readonly pauseChip: HTMLElement;
  private readonly muteChip: HTMLElement;

  private displayedScore = 0;
  private targetScore = 0;

  constructor(root: HTMLElement) {
    this.root = root;
    const style = document.createElement("style");
    style.textContent = CSS;
    document.head.appendChild(style);

    root.innerHTML = `
      <div class="bar top">
        <div class="col"><div class="label">Score</div><div class="value" data-score>0</div></div>
        <div class="col center"><div class="label">Level</div><div class="value gold" data-level>1</div></div>
        <div class="col" style="text-align:right"><div class="label">High</div><div class="value mag" data-high>0</div></div>
      </div>
      <div class="overlay"><div class="big" data-big></div><div class="sub" data-sub></div></div>
      <div class="bar bottom">
        <div class="tag"><div class="icons" data-lives></div>
          <div class="chip" data-pause>Paused</div><div class="chip" data-mute>Muted</div></div>
        <div class="icons" data-fruit></div>
      </div>`;

    this.scoreEl = root.querySelector("[data-score]") as HTMLElement;
    this.highEl = root.querySelector("[data-high]") as HTMLElement;
    this.levelEl = root.querySelector("[data-level]") as HTMLElement;
    this.livesEl = root.querySelector("[data-lives]") as HTMLElement;
    this.fruitEl = root.querySelector("[data-fruit]") as HTMLElement;
    this.overlay = root.querySelector(".overlay") as HTMLElement;
    this.overlayBig = root.querySelector("[data-big]") as HTMLElement;
    this.overlaySub = root.querySelector("[data-sub]") as HTMLElement;
    this.pauseChip = root.querySelector("[data-pause]") as HTMLElement;
    this.muteChip = root.querySelector("[data-mute]") as HTMLElement;
  }

  /** Show/hide the whole HUD (hidden on the attract screen). */
  setVisible(v: boolean): void {
    this.root.style.display = v ? "flex" : "none";
  }

  setScore(score: number): void {
    this.targetScore = score;
  }

  /** Snap immediately (e.g. on reset), no count-up. */
  resetScore(score: number): void {
    this.targetScore = score;
    this.displayedScore = score;
    this.scoreEl.textContent = String(score);
  }

  setHighScore(n: number): void {
    this.highEl.textContent = String(n);
  }

  setLevel(n: number): void {
    this.levelEl.textContent = String(n);
  }

  setLives(n: number): void {
    this.livesEl.replaceChildren();
    for (let i = 0; i < n; i++) {
      this.livesEl.appendChild(
        iconCanvas(26, (ctx) => drawPacIcon(ctx, 26, COL.pacman)),
      );
    }
  }

  setFruitHistory(types: readonly FruitType[]): void {
    this.fruitEl.replaceChildren();
    // most-recent last, show up to 7
    for (const t of types.slice(-7)) {
      this.fruitEl.appendChild(iconCanvas(30, (ctx) => drawFruit(ctx, t, 30)));
    }
  }

  showOverlay(big: string, sub: string, glow: "gold" | "cyan" | "mag"): void {
    this.overlayBig.className = `big hud-glow-${glow}`;
    this.overlayBig.textContent = big;
    this.overlaySub.className = sub ? "sub pulse" : "sub";
    this.overlaySub.textContent = sub;
    this.overlay.classList.add("on");
  }

  hideOverlay(): void {
    this.overlay.classList.remove("on");
  }

  setPaused(v: boolean): void {
    this.pauseChip.classList.toggle("on", v);
  }

  setMuted(v: boolean): void {
    this.muteChip.classList.toggle("on", v);
  }

  /** Per-frame count-up animation toward the target score. */
  update(): void {
    if (this.displayedScore === this.targetScore) return;
    const diff = this.targetScore - this.displayedScore;
    const step = Math.max(1, Math.ceil(Math.abs(diff) / 8));
    this.displayedScore += Math.sign(diff) * Math.min(step, Math.abs(diff));
    this.scoreEl.textContent = String(this.displayedScore);
  }
}
