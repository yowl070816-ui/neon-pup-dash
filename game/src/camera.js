// The camera: a close look at the pup on the title, then a chase behind it.
import { lookAt, perspective, times } from './gl.js';

const ease = (t) => t * t * (3 - 2 * t);

const CHASE = {
	wide: { eye: [0, -5, 3.2], look: [0, 7, 0.6], fov: 0.8 },
	tall: { eye: [0, -7.8, 4.7], look: [0, 6.0, 0.9], fov: 1.22 },
};
/** The title: low before the board, with room behind him for what is after him. */
const CHASED = {
	wide: { eye: [-0.72, -3.2, 0.96], look: [-1.22, 0, 1.70], fov: 0.95 },
	tall: { eye: [0.1, -6.2, 0.7], look: [0.05, 0, 1.44], fov: 0.98 }, // he stands over the words, board and all
};
const HERO = {
	wide: { eye: [-0.62, -3.95, 1.02], look: [-1.25, 0, 1.33], fov: 0.74 },
	tall: { eye: [0.1, -6.1, 1.25], look: [0.05, 0, 2.06], fov: 0.86 }, // he stands under the scores
};

export function createCamera() {
	const state = { x: 0, dip: 0, dipSpeed: 0, roll: 0, rush: 0, up: 0, plunge: 0, still: CHASED };
	let view = null;

	return {
		/** `chase`: 0 looks at the pup's face, 1 rides behind it. */
		step(dt, { pupX, pupZ, lean, pace, chase, shake, time, aspect, calm, landed, screen, aloft, diving }) {
			const shape = aspect > 0.95 ? 'wide' : 'tall';
			state.x += (pupX * (shape === 'wide' ? 0.66 : 0.8) - state.x) * Math.min(1, dt * 9);
			state.roll += ((calm ? 0 : -lean * 0.035) - state.roll) * Math.min(1, dt * 7);
			state.rush += (pace - state.rush) * Math.min(1, dt * 2.5);
			// Carried by the owls, he keeps his place in the picture: the whole street is below him.
			state.up += ((aloft ? 1 : 0) - state.up) * Math.min(1, dt * (aloft ? 7 : 11));
			state.plunge += ((diving ? 1 : 0) - state.plunge) * Math.min(1, dt * (diving ? 16 : 6));
			if (landed) state.dipSpeed -= 1.5 + state.plunge * 3.5;
			state.dipSpeed += (-state.dip * 190 - state.dipSpeed * 17) * dt;
			state.dip += state.dipSpeed * dt;

			const k = ease(chase);
			if (screen !== 'playing') state.still = screen === 'gameOver' ? HERO : CHASED;
			const [hero, ride] = [state.still, CHASE].map((from) => from[shape]);
			const between = (a, b) => a.map((v, i) => v + (b[i] - v) * k);
			const eye = between(hero.eye, ride.eye);
			const look = between(hero.look, ride.look);
			const out = Math.sin(k * Math.PI);
			eye[0] += state.x * k - out * 1.2;
			look[0] += (pupX * 0.35 + state.x * 0.5) * k;
			eye[2] += (pupZ * (0.4 + 0.62 * state.up) + state.dip) * k + out * 0.4;
			look[2] += (pupZ * (0.55 + 0.27 * state.up) + state.dip * 0.5) * k;
			if (!calm) {
				eye[0] += Math.sin(time * 0.5) * 0.05 * (1 - k);
				const jolt = shake * shake * 0.22 + state.rush * 0.006 * k;
				eye[0] += Math.sin(time * 71) * jolt;
				eye[2] += Math.cos(time * 83) * jolt;
			}
			eye[1] += state.rush * 0.55 * k;
			const fov = hero.fov + (ride.fov - hero.fov) * k + (state.rush * 0.16 + state.plunge * 0.13) * k;
			const matrix = times(perspective(fov, aspect, 0.25, 420), lookAt(eye, look, state.roll));
			view = { matrix, back: new DOMMatrix(Array.from(matrix)).inverse().toFloat32Array(), eye, rush: state.rush };
			return view;
		},

		project(at, bend) {
			const far = Math.max(at[1], 0) ** 2;
			const p = [at[0] + bend[0] * far, at[1], at[2] + bend[1] * far, 1];
			const m = view.matrix;
			const [x, y, , w] = [0, 1, 2, 3].map((r) => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r]);
			return [(x / w) * 0.5 + 0.5, 0.5 - (y / w) * 0.5];
		},
	};
}
