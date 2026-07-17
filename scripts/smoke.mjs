// Headless smoke test for the simulation. Run with: npm run smoke  (npx tsx scripts/smoke.mjs)
//
// Constructs the sim with a fixed seed, drives Pac-Man with a greedy
// nearest-dot BFS controller, steps 120 simulated seconds of fixed ticks, and
// asserts: pellets get eaten, score rises, scatter/chase modes cycle, ghost
// states change, frightened triggers, and every position stays finite.

import { GameSimulation } from "../src/systems/index.ts";
import { isWalkable, MAZE_COLS, MAZE_ROWS } from "../src/data/maze.ts";

const failures = [];
const assert = (cond, msg) => {
  if (!cond) failures.push(msg);
};

const sim = new GameSimulation({ seed: 12345 });

// ---- Event counters ------------------------------------------------------------
const counts = Object.create(null);
const track = (name) => sim.on(name, () => { counts[name] = (counts[name] ?? 0) + 1; });
for (const name of [
  "pelletEaten", "powerPelletEaten", "ghostEaten", "pacmanDied", "fruitSpawned",
  "fruitEaten", "fruitExpired", "levelCleared", "levelStarted", "gameOver",
  "extraLife", "scoreChanged", "readyStarted", "readyEnded",
]) track(name);

const modeSequence = [];
sim.on("modeChanged", ({ mode }) => modeSequence.push(mode));
const ghostStateChanges = [];
sim.on("ghostStateChanged", (e) => ghostStateChanges.push(`${e.name}:${e.mode}`));

// ---- Greedy nearest-dot driver ---------------------------------------------------
const DIRS = [
  ["up", 0, -1],
  ["left", -1, 0],
  ["down", 0, 1],
  ["right", 1, 0],
];

function bfsDirection(snapshot) {
  const { pelletMap, pacman } = snapshot;
  const start = [pacman.tileX, pacman.tileY];
  if (start[0] < 0 || start[0] >= MAZE_COLS) return null; // mid tunnel-wrap
  const seen = new Uint8Array(MAZE_COLS * MAZE_ROWS);
  const queue = [[start[0], start[1], null]];
  seen[start[1] * MAZE_COLS + start[0]] = 1;
  while (queue.length) {
    const [c, r, firstDir] = queue.shift();
    if (pelletMap[r]?.[c] > 0 && firstDir) return firstDir;
    for (const [dir, dc, dr] of DIRS) {
      const nc = c + dc, nr = r + dr;
      if (nc < 0 || nc >= MAZE_COLS || nr < 0 || nr >= MAZE_ROWS) continue;
      if (!isWalkable(nc, nr) || seen[nr * MAZE_COLS + nc]) continue;
      seen[nr * MAZE_COLS + nc] = 1;
      queue.push([nc, nr, firstDir ?? dir]);
    }
  }
  return null;
}

// ---- Run 120 simulated seconds -----------------------------------------------------
sim.startGame();

const TICK_MS = 1000 / 60;
const TOTAL_TICKS = 120 * 60;
let nanFailures = 0;
let maxScoreSeen = 0;

for (let t = 0; t < TOTAL_TICKS; t++) {
  const snap = sim.getSnapshot();
  if (snap.state === "playing") {
    const dir = bfsDirection(snap);
    if (dir) sim.setDesiredDirection(dir);
  }
  sim.update(TICK_MS);

  if (t % 30 === 0) {
    const s = sim.getSnapshot();
    const positions = [
      s.pacman.pixelX, s.pacman.pixelY,
      ...s.ghosts.flatMap((g) => [g.pixelX, g.pixelY]),
    ];
    if (!positions.every(Number.isFinite)) {
      nanFailures++;
      if (nanFailures === 1) failures.push(`non-finite position at tick ${t}: ${positions}`);
    }
    for (const g of s.ghosts) {
      if (g.tileY < -4 || g.tileY > MAZE_ROWS + 4 || g.tileX < -3 || g.tileX > MAZE_COLS + 3) {
        failures.push(`ghost ${g.name} out of bounds at tick ${t}: (${g.tileX},${g.tileY})`);
      }
    }
    maxScoreSeen = Math.max(maxScoreSeen, s.score);
  }
}

const end = sim.getSnapshot();

// ---- Assertions ---------------------------------------------------------------------
assert((counts.pelletEaten ?? 0) >= 50, `pellets eaten: ${counts.pelletEaten ?? 0} (want >= 50)`);
assert((counts.powerPelletEaten ?? 0) >= 1, `power pellets eaten: ${counts.powerPelletEaten ?? 0} (want >= 1)`);
assert(maxScoreSeen > 0, "score never increased");
assert(modeSequence.length >= 2, `modeChanged events: ${modeSequence.length} (want >= 2)`);
assert(modeSequence.includes("chase"), "no scatter->chase transition observed");
assert(modeSequence.includes("frightened"), "frightened mode never triggered");
assert(ghostStateChanges.length >= 3, `ghostStateChanged events: ${ghostStateChanges.length}`);
assert(ghostStateChanges.some((s) => s.endsWith(":leavingHouse")), "no ghost ever left the house");
assert(nanFailures === 0, `${nanFailures} snapshots had non-finite positions`);
assert(end.pelletsRemaining < 244, "no dots removed from pellet map");
assert(
  end.pelletsRemaining === 244 - (counts.pelletEaten ?? 0) - (counts.powerPelletEaten ?? 0)
    || (counts.levelCleared ?? 0) > 0,
  `pellet bookkeeping mismatch: remaining=${end.pelletsRemaining}, eaten=${(counts.pelletEaten ?? 0) + (counts.powerPelletEaten ?? 0)}`,
);

// ---- Report ---------------------------------------------------------------------------
console.log("=== smoke results after 120 simulated seconds ===");
console.log("final state:", end.state, "| level:", end.level, "| lives:", end.lives);
console.log("score:", end.score, "| high score:", end.highScore, "| pellets remaining:", end.pelletsRemaining);
console.log("event counts:", counts);
console.log("mode sequence:", modeSequence.join(" -> "));
console.log("ghost transitions (first 12):", ghostStateChanges.slice(0, 12).join(", "));

if (failures.length) {
  console.error("\nSMOKE FAILED:");
  for (const f of failures) console.error(" -", f);
  process.exit(1);
}
console.log("\nSMOKE OK");
