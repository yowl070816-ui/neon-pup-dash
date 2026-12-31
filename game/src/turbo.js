// Turbo: three rush orders turn the pup into a comet that smashes every hazard.
import { RUSH } from './palette.js';
import { PUFF, SPARK, STREAK, add, burst, say } from './sparks.js';
import { shock } from './board.js';

const WHITE = [0.8, 0.93, 1];
const RIBS = 16;
const SIDES = 8;

/** The shell of light he pushes before him: faceted octagonal Mach rails and swept ribs, no hollow rings. */
export function drawComet(sprites, x, z, power, time) {
	const middle = z + 0.75;
	const at = (u, turn) => [x + Math.cos(turn) * 1.12 * Math.sqrt(u), 1.7 - 2.7 * u, Math.max(0.05, middle + Math.sin(turn) * 1.12 * Math.sqrt(u))];
	// Three faceted octagonal shock bands pulse back along the comet cone without crossing the pup's face.
	for (let i = 0; i < 3; i++) {
		const u = (i / 3 + time * 2.6) % 1;
		const glow = power * 1.45 * u * (1 - u * u);
		for (let k = 0; k < SIDES; k++) {
			const a0 = ((k + 0.5) / SIDES) * Math.PI * 2;
			const a1 = ((k + 1.5) / SIDES) * Math.PI * 2;
			const a = at(u, a0);
			const b = at(u, a1);
			sprites.loose([...a, 0.026], [b[0] - a[0], b[1] - a[1], b[2] - a[2], STREAK], k % 2 ? RUSH : WHITE, glow);
		}
	}
	for (let i = 0; i < RIBS; i++) {
		const turn = (i / RIBS) * Math.PI * 2 + time * 1.7;
		const flicker = 0.6 + 0.4 * Math.sin(time * 43 + i * 2.4);
		for (const [from, to] of [[0.05, 0.4], [0.36, 0.85], [0.8, 1.7]]) {
			const [a, b] = [at(from, turn), at(to, turn)];
			sprites.loose([...a, 0.035], [...b.map((v, k) => v - a[k]), STREAK], i % 3 ? RUSH : WHITE, power * flicker * (i % 3 ? 2.1 : 1.1));
		}
	}
	sprites.loose([x, 1.8, middle, 0.38], [0, 0, 0, SPARK], WHITE, power * 1.4);
	sprites.loose([x, 0, 0.08, 1.9], [0, 0, 0, PUFF], RUSH, power * 0.5);
}

export function igniteTurbo(sparks, run) {
	shock(sparks, run.x, RUSH, 15);
	burst(sparks, [run.x, 0.8, run.y + 1], 54, RUSH, 8, { ahead: 9 });
	// Radial blue-white Mach streaks burst cleanly outward without stacking circular rings over the pup.
	for (let i = 0; i < 16; i++) {
		const turn = (i / 16) * Math.PI * 2;
		const speed = 7 + (i % 2) * 3;
		add(sparks, {
			x: run.x + Math.cos(turn) * 0.4, y: 0.6, z: run.y + 0.6 + Math.sin(turn) * 0.35,
			vx: Math.cos(turn) * speed, vy: 4 + Math.random() * 4, vz: Math.sin(turn) * speed * 0.6 + 1.2,
			color: i % 2 ? WHITE : RUSH, kind: STREAK, size: 0.055, streak: 0.07, drag: 4, life: 0.34, power: 4.5,
		});
	}
}

/** What was in the way bursts; the longer the chain, the bigger. */
export function smashHazard(sparks, run, { chain, dive }) {
	const at = [run.x, 1.6, run.y + 1];
	burst(sparks, at, 34, [1, 0.32, 0.12], 9, { ahead: 14 });
	burst(sparks, at, 20, WHITE, 7, { ahead: 16 });
	for (let i = 0; i < 12; i++) {
		const turn = (i / 12) * Math.PI * 2;
		const speed = 8 + (i % 2) * 3;
		add(sparks, {
			x: at[0], y: at[1], z: at[2],
			vx: Math.cos(turn) * speed, vy: 8 + Math.random() * 5, vz: Math.sin(turn) * speed * 0.7 + 1.5,
			color: i % 2 ? WHITE : [1, 0.5, 0.2], kind: STREAK, size: 0.05, streak: 0.065, drag: 4.5, life: 0.28, power: 4.8,
		});
	}
	// A longer chain earns a bigger headline, with a warm accent at the sixth smash.
	const size = 44 + Math.min(chain, 6) * 1.5;
	say(sparks, [run.x, 0, run.y + 2.5], (dive ? 'DIVE ' : '') + (chain > 1 ? `SMASH x${chain}` : 'SMASH!'), chain >= 6 ? '#fff0a0' : '#ffffff', size);
}
