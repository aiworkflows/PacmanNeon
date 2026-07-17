// Small seedable PRNG (mulberry32) so frightened-ghost movement is deterministic
// and reproducible for tests. Pure, no globals.

export class Rng {
  private state: number;

  constructor(seed = 0x9e3779b9) {
    this.state = seed >>> 0;
  }

  /** Reset the generator to a known seed. */
  reset(seed: number): void {
    this.state = seed >>> 0;
  }

  /** Next float in [0, 1). */
  next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Integer in [0, n). */
  int(n: number): number {
    return Math.floor(this.next() * n);
  }

  /** Pick a random element; caller guarantees non-empty. */
  pick<T>(items: readonly T[]): T {
    return items[this.int(items.length)];
  }
}
