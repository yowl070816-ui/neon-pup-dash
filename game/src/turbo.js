// Turbo: three rush orders turn the pup into a comet that smashes every hazard.
import { RUSH } from './palette.js';
import { PUFF, RING, SPARK, STREAK, burst, ring, say } from './sparks.js';
import { shock } from './board.js';

const WHITE = [0.8, 0.93, 1];
const RIBS = 16;

/** The shell of light he pushes before him. */
export function drawComet(sprites, x, z, power, time) {
	const middle = z + 0.75;
	const at = (u, turn) => [x + Math.cos(turn) * 1.12 * Math.sqrt(u), 1.7 - 2.7 * u, Math.max(0.05, middle + Math.sin(turn) * 1.12 * Math.sqrt(u))];
	for (let i = 0; i < 4; i++) {
		const u = (i / 4 + time * 2.6) % 1;
		sprites.loose([x, 1.7 - 2.7 * u, middle, 1.36 * Math.sqrt(u)], [0, 0, 0, RING], RUSH, power * 1.1 * u * (1 - u * u));
	}
	for (let i = 0; i < RIBS; i++) {
		const turn = (i / RIBS) * Math.PI * 2 + time * 1.7;
		const flicker = 0.6 + 0.4 * Math.sin(time * 43 + i * 2.4);
		for (const [from, to] of [[0.05, 0.4], [0.36, 0.85], [0.8, 1.7]]) {
			const [a, b] = [at(from, turn), at(to, turn)];
			sprites.loose([...a, 0.035], [...b.map((v, k) => v - a[k]), STREAK], i % 3 ? RUSH : WHITE, power * flicker * (i % 3 ? 2.1 : 1.1));
		}
	}
	sprites.loose([x, 1.8, middle, 0.5], [0, 0, 0, SPARK], WHITE, power * 1.6);
	sprites.loose([x, 0, 0.08, 1.9], [0, 0, 0, PUFF], RUSH, power * 0.5);
}

export function igniteTurbo(sparks, run) {
	shock(sparks, run.x, RUSH, 15);
	burst(sparks, [run.x, 0.8, run.y + 1], 60, RUSH, 8, { ahead: 9 });
	for (const size of [0.3, 1.2, 2.4]) ring(sparks, [run.x, 1, run.y + 1], RUSH, size, 9);
}

/** What was in the way bursts; the longer the chain, the bigger. */
export function smashHazard(sparks, run, { chain }) {
	const at = [run.x, 1.6, run.y + 1];
	burst(sparks, at, 34, [1, 0.32, 0.12], 9, { ahead: 14 });
	burst(sparks, at, 20, WHITE, 7, { ahead: 16 });
	ring(sparks, at, [1, 0.5, 0.2], 0.4, 13);
	// A longer chain earns a bigger headline, with a warm accent at the sixth smash.
	const size = 44 + Math.min(chain, 6) * 1.5;
	say(sparks, [run.x, 0, run.y + 2.5], chain > 1 ? `SMASH x${chain}` : 'SMASH!', chain >= 6 ? '#fff0a0' : '#ffffff', size);
}
