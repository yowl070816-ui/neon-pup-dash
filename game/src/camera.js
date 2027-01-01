// The camera: a close look at the pup on the title, then a chase behind it.
import { lookAt, perspective, times } from './gl.js';

/** A hand that is pushed about: slow and quick swings together, never the same twice. */
const sway = (t, k) => Math.sin(t * 23 + k) * 0.55 + Math.sin(t * 37.7 + k * 2.3) * 0.3 + Math.sin(t * 61.3 + k * 4.1) * 0.15;

const ease = (t) => t * t * (3 - 2 * t);

const CHASE = {
	wide: { eye: [0, -3.7, 3.35], look: [0, 6, -0.42], fov: 0.88 },
	tall: { eye: [0, -7.8, 4.7], look: [0, 6.0, 0.9], fov: 1.22 },
};
/** The title: face to face with him, and the whole truck beside him. */
const FACES = {
	wide: { eye: [-0.3, -2.64, 1.3], look: [-0.5, 0, 1.36], fov: 1.0 },
	tall: { eye: [0, -3.3, 0.85], look: [0.2, 0, 1.3], fov: 1.2 },
};
const HERO = {
	wide: { eye: [-0.62, -3.95, 1.02], look: [-1.25, 0, 1.33], fov: 0.74 },
	tall: { eye: [0.1, -6.1, 1.25], look: [0.05, 0, 2.06], fov: 0.86 }, // he stands under the scores
};
/** After a good run: he is up on the truck's head. */
const TOP_DOG = {
	wide: { eye: [-0.5, -3.7, 2.2], look: [-1.18, 0, 3.22], fov: 0.95 },
	tall: { eye: [0.1, -7.2, 3.0], look: [0.05, 0, 4.15], fov: 0.98 },
};

export function createCamera() {
	const state = { x: 0, dip: 0, dipSpeed: 0, roll: 0, rush: 0, up: 0, plunge: 0, kick: 0, kickSpeed: 0, punch: 0, still: FACES };
	let view = null;

	return {
		/** `chase`: 0 looks at the pup's face, 1 rides behind it. */
		step(dt, { pupX, pupZ, lean, pace, chase, shake, time, aspect, calm, landed, screen, proud, aloft, diving }) {
			const shape = aspect > 0.95 ? 'wide' : 'tall';
			state.x += (pupX * (shape === 'wide' ? 0.66 : 0.8) - state.x) * Math.min(1, dt * 9);
			state.roll += ((calm ? 0 : -lean * 0.035) - state.roll) * Math.min(1, dt * 7);
			state.rush += (pace - state.rush) * Math.min(1, dt * 2.5);
			// Carried by the owls, he keeps his place in the picture: the whole street is below him.
			// The camera needs a moment to come after him, so that he is seen to rise.
			state.up += ((aloft ? 1 : 0) - state.up) * Math.min(1, dt * (aloft ? 3.4 : 11));
			state.plunge += ((diving ? 1 : 0) - state.plunge) * Math.min(1, dt * (diving ? 16 : 6));
			if (landed && !calm) state.dipSpeed -= 1.5 + state.plunge * 3.5;
			state.dipSpeed += (-state.dip * 190 - state.dipSpeed * 17) * dt;
			state.dip += state.dipSpeed * dt;

			state.kickSpeed += (-state.kick * 210 - state.kickSpeed * 15) * dt;
			state.kick += state.kickSpeed * dt;
			state.punch *= Math.exp(-dt * 4.5);

			const k = ease(chase);
			if (screen !== 'playing') state.still = screen !== 'gameOver' ? FACES : proud ? TOP_DOG : HERO;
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
				eye[0] += Math.sin(time * 0.5) * 0.03 * (1 - k);
				const jolt = shake * shake * 0.24 + state.rush * 0.006 * k;
				eye[0] += sway(time, 0) * jolt + (calm ? 0 : state.kick) * k;
				eye[2] += sway(time, 5) * jolt;
				look[0] += sway(time, 9) * jolt * 0.8;
				look[2] += sway(time, 14) * jolt * 0.8;
			}
			const roll = state.roll + (calm ? 0 : sway(time * 0.7, 20) * shake * shake * 0.03 - state.kick * 0.12);
			eye[1] += (state.rush * 0.55 - 0.9 * state.up) * k;
			const fov = hero.fov + (ride.fov - hero.fov) * k + (state.rush * 0.16 + state.plunge * 0.13 + (calm ? 0 : state.punch * 0.1)) * k;
			const matrix = times(perspective(fov, aspect, 0.25, 420), lookAt(eye, look, roll));
			view = { matrix, back: new DOMMatrix(Array.from(matrix)).inverse().toFloat32Array(), eye, zoom: 0.5 / Math.tan(fov / 2) };
			return view;
		},

		/** A blow pushes the camera aside, and it swings back; a burst of speed opens it wide. */
		hit(side, burst = 0) {
			state.kickSpeed += side * 2.6;
			state.punch = Math.max(state.punch, burst);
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
