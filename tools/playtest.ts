// Plays many whole runs with the autopilot, no browser needed: node tools/playtest.ts [runs]
// Fails when a street cannot be ridden cleanly, a run does not last exactly 60 seconds, or daring does not pay.
import { RUN_SECONDS } from '../game/src/risingDifficulty.js';
import { scoreOf, startRun, steer, stepRun } from '../game/src/dodgeThrowSmash.js';
import { autopilot } from './autopilot.js';

const runs = Number(process.argv[2] ?? 300);
const step = 1 / 120;
const scores: number[] = [];
const combos: number[] = [];
const daring: number[] = [];
let rushes = 0;
const fed = { careful: 0, bold: 0, perfect: 0, windows: 0 };
let boldCrashes = 0;
let lifts = 0;
let dives = 0;
let powers = 0;
let stars = 0;
let shielded = 0;
let afterLanding = 0;
let crashes = 0;
let wrongLength = 0;

for (let seed = 1; seed <= runs; seed++) {
  const run = startRun(seed);
  let frames = 0;
  while (!run.over) {
    autopilot(run, steer);
    stepRun(run, step);
    run.events.length = 0;
    frames++;
  }
  if (Math.abs(frames * step - RUN_SECONDS) > 0.05) wrongLength++;
  crashes += run.crashes;
  scores.push(scoreOf(run));
  combos.push(run.bestCombo);
  fed.careful += run.fed;

  // The same street again, this time dashing out for every rush order.
  const bold = startRun(seed);
  let landed = -9;
  while (!bold.over) {
    autopilot(bold, steer, true);
    if (bold.aloft) landed = bold.time;
    stepRun(bold, step);
    for (const event of bold.events) {
      if (event.type === 'throw' || event.type === 'missed') fed.windows++;
      if (event.type === 'catch' && event.sky) stars++;
      if (event.type === 'shielded') shielded++;
      if (event.type === 'crash' && bold.time - landed < 0.7) afterLanding++;
    }
    bold.events.length = 0;
  }
  daring.push(scoreOf(bold));
  rushes += bold.rushes;
  boldCrashes += bold.crashes;
  lifts += bold.lifts;
  dives += bold.dives;
  powers += bold.powers;
  fed.bold += bold.fed;
  fed.perfect += bold.perfects;
}

scores.sort((a, b) => a - b);
const at = (share: number): number => scores[Math.floor((scores.length - 1) * share)]!;
console.log(`runs ${runs}, crashes per run ${(crashes / runs).toFixed(2)}, wrong length ${wrongLength}`);
console.log(`score p10 ${at(0.1)}, median ${at(0.5)}, p90 ${at(0.9)}, best ${at(1)}`);
console.log(`best combo, mean ${(combos.reduce((a, b) => a + b, 0) / runs).toFixed(1)}`);

daring.sort((a, b) => a - b);
const dared = daring[Math.floor(daring.length / 2)]!;
console.log(`daring runs: median ${dared}, rush orders per run ${(rushes / runs).toFixed(1)}, crashes ${(boldCrashes / runs).toFixed(2)}`);
console.log(`owls fed per run: careful ${(fed.careful / runs).toFixed(1)}, daring ${(fed.bold / runs).toFixed(1)} of ${(fed.windows / runs).toFixed(1)}, perfect throws ${(fed.perfect / runs).toFixed(1)}`);

console.log(`owl lifts per run ${(lifts / runs).toFixed(1)}, dives ${(dives / runs).toFixed(1)}, crashes on landing ${afterLanding}`);
console.log(`powers per run ${(powers / runs).toFixed(1)}, hits a shield took ${(shielded / runs).toFixed(2)}, stars per flight ${(stars / lifts).toFixed(1)}`);

// And a run nobody steers: it must still end on time, and win nothing.
const idle = startRun(7);
while (!idle.over) stepRun(idle, step);
console.log(`idle run: score ${scoreOf(idle)}, crashes ${idle.crashes}, owls fed ${idle.fed}, hazards smashed ${idle.smashes}`);

if (wrongLength > 0 || crashes / runs > 1 || dared < at(0.5) * 1.15 || lifts < runs || afterLanding > 0 || scoreOf(idle) + idle.fed + idle.smashes > 0) {
  console.error('playtest failed');
  process.exitCode = 1;
}
