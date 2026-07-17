// Central neon palette + a couple of tiny color helpers. Shared by the Phaser
// scenes, the procedural canvas art, and the DOM HUD so the whole shell reads
// as one coherent "NEON PROTOCOL" look.

/** Colors as 0xRRGGBB numbers (Phaser wants numbers). */
export const COL = {
  space: 0x05060f,
  spaceDeep: 0x02030a,

  wall: 0x2b6bff, // electric blue conduit
  wallGlow: 0x6a2cff, // violet outer glow
  wallHot: 0x9ad0ff, // bright inner highlight
  door: 0xff7bd5, // ghost-house gate

  pellet: 0xffe680,
  pelletGlow: 0xffb64d,
  power: 0x66f0ff,
  powerGlow: 0xff5ecb,

  pacman: 0xffd23f,
  pacmanHot: 0xfff6cc,

  blinky: 0xff2a6d,
  pinky: 0xff8ad0,
  inky: 0x27e6ff,
  clyde: 0xffb14e,

  fright: 0x3b4bff,
  frightDeep: 0x141a5c,
  frightFlash: 0xf4f6ff,

  eyeWhite: 0xeef6ff,
  eyePupil: 0x2b6bff,

  hudCyan: 0x53f2ff,
  hudMagenta: 0xff5ecb,
  hudGold: 0xffd23f,
} as const;

/** #rrggbb string for DOM/CSS or canvas contexts. */
export function hex(n: number): string {
  return "#" + n.toString(16).padStart(6, "0");
}

/** rgba() string with alpha for canvas glows. */
export function rgba(n: number, a: number): string {
  const r = (n >> 16) & 0xff;
  const g = (n >> 8) & 0xff;
  const b = n & 0xff;
  return `rgba(${r},${g},${b},${a})`;
}

/** Linear blend between two 0xRRGGBB colors, t in [0,1]. */
export function mix(a: number, b: number, t: number): number {
  const ar = (a >> 16) & 0xff,
    ag = (a >> 8) & 0xff,
    ab = a & 0xff;
  const br = (b >> 16) & 0xff,
    bg = (b >> 8) & 0xff,
    bb = b & 0xff;
  const r = Math.round(ar + (br - ar) * t);
  const g = Math.round(ag + (bg - ag) * t);
  const bl = Math.round(ab + (bb - ab) * t);
  return (r << 16) | (g << 8) | bl;
}

/** Signature ghost color by name. */
export function ghostColor(name: string): number {
  switch (name) {
    case "blinky":
      return COL.blinky;
    case "pinky":
      return COL.pinky;
    case "inky":
      return COL.inky;
    case "clyde":
      return COL.clyde;
    default:
      return 0xffffff;
  }
}
