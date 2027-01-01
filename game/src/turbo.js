// Turbo energy aura, shield barrier, and magnet filaments.
import { hash } from './dodgeThrowSmash.js';
import { RUSH, linear } from './palette.js';
import { AURA_FLAME, AURA_GROUND, PUFF, SHIELD_SHARD, SHIELD_SHELL, SPARK, STREAK, add, say } from './sparks.js';

const WHITE = [0.9, 0.98, 1];
const SHIELD_TINT = linear('#c8f4ff');
const MAGNET_TINT = linear('#ff5ad8');
const MAGNET_HOT = [1, 0.72, 0.95];
const DUST = [0.24, 0.34, 0.52];
const PEBBLE = [0.26, 0.34, 0.50];
const DROPLET = [0.68, 0.88, 1];
// How a glowing piece cools: white-hot, its own color, dark.
const EMBER = [[0.55, 0.88, 1], [0.08, 0.45, 1], [0.01, 0.06, 0.5]];
const DEBRIS = [[1, 0.88, 0.52], [1, 0.36, 0.12], [0.22, 0.05, 0.04]];

const clamp = (x, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, x));
const smooth = (t) => {
	t = clamp(t);
	return t * t * (3 - 2 * t);
};

// Deterministic phase tracker keyed only off the game clock argument (never wall clock).
let turboStart = -99;
let lastDraw = -99;
let pendingIgnite = false;

/**
 * The turbo flame around him: one upright sheet behind him, on which stage.js lets a real gas burn.
 * Gives back how the fire is fed now, or null once the last of it is spent.
 */
export function drawComet(sprites, x, z, power, time, { left = 0, calm = false } = {}) {
	if (pendingIgnite || time < lastDraw) {
		turboStart = pendingIgnite ? time : -99;
		pendingIgnite = false;
	}
	if (power > 0.02 && left > 0) lastDraw = time;
	if (time - lastDraw > 0.8) return null;
	const age = time - turboStart;
	// For a moment the fire is drawn in. Then it bursts out, and burns on until its gas runs dry.
	const draw = age < 0.12 ? 1.6 : 0;
	const blast = age >= 0.12 && age < 0.22 ? 2 : 0;
	const start = smooth((age - 0.06) / 0.08);
	const strength = left > 0 ? start * (0.4 + 0.6 * smooth(left / 0.9)) : 0;
	sprites.loose([x, 0.5, z + 1.75, 2.4], [2.1, 0, 0, AURA_FLAME], RUSH, calm ? 0.7 : 1);
	if (age >= 0.13 && age < 0.42) {
		const p = (age - 0.13) / 0.29;
		sprites.loose([x, 0.12, 0.07, 0.85 + p * 2.5], [0.8 + p * 2.2, 1, p, AURA_GROUND], RUSH, (1 - p) * 1.6);
	}
	return { x, z, strength, blast: calm ? blast * 0.4 : blast, draw };
}

/** Embers torn off the flame: `sideways` is his speed across the street, which they keep. */
export function flameEmbers(sparks, run, dt, power, sideways, calm) {
	sparks.emberDue = Math.min(3, (sparks.emberDue ?? 0) + dt * power * (calm ? 11 : 44));
	for (; sparks.emberDue >= 1; sparks.emberDue--) {
		const id = (sparks.embers = (sparks.embers ?? 0) + 1);
		const h = (k) => hash(id, k);
		const side = id % 2 ? 1 : -1;
		// From beside and behind him, so that his face and the road ahead stay clear.
		add(sparks, {
			x: run.x + side * (0.28 + h(1) * 0.44), y: -0.34 + h(2) * 0.28, z: run.y + 0.16 + h(3) * 1.5,
			vx: sideways * (0.5 + h(4) * 0.4) + side * (0.6 + h(5) * 1.5), vy: -1 - h(6) * 3, vz: Math.max(-2.2, run.vy * 0.45) + 1.5 + h(7) * 2.2,
			cool: EMBER, size: 0.016 + h(8) * 0.022, power: 5 + h(9) * 2,
			buoy: 16 + h(10) * 8, gravity: 14, drag: 1.4 + h(11), sway: 1 + h(12) * 5, along: 0.7, bounce: 0.5, bounces: 1 + (id % 2), life: 0.65 + h(13) * 0.45,
		});
	}
}

/** Ignition: light is drawn in, then grit, water and embers are blown off the wet road. */
export function igniteTurbo(sparks, run, calm) {
	pendingIgnite = true;
	const core = { x: run.x, y: 0.15, z: run.y + 0.92, strength: 16 };
	const seed = Math.floor(run.time * 100) * 37;
	const around = (count, make) => {
		const n = calm ? Math.ceil(count / 4) : count;
		for (let i = 0; i < n; i++) {
			const h = (k) => hash(seed + i, count + k);
			const turn = ((i + h(0) * 0.6) / n) * Math.PI * 2;
			add(sparks, make(Math.cos(turn), Math.sin(turn), h, i));
		}
	};
	const blown = (c, s, speed) => ({
		x: run.x, y: 0.12, z: 0.06, ox: c * 0.3, oy: s * 0.22, anchor: run, wait: 0.14, size: 0, power: 0,
		vx: c * speed, vy: s * speed * 0.7 - 1, along: 0.65,
	});
	around(16, (c, s, h, i) => {
		const far = 1.9 + h(1) * 1.5;
		return { x: run.x + c * far, y: 0.15 + s * far * 0.65, z: run.y + 0.25 + h(2) * 1.55, color: i % 2 ? WHITE : RUSH, kind: STREAK, size: 0.032, streak: 0.028, life: 0.13 + h(3) * 0.04, power: 3.8, pull: core };
	});
	// Light grit flies far and bounces twice, heavy grit soon lies still.
	around(16, (c, s, h) => {
		const weight = h(1);
		return { ...blown(c, s, 7.6 - weight * 3.4), vz: 4 - weight * 2, color: PEBBLE, holdSize: 0.03 + weight * 0.035, holdPower: 2.6, gravity: 17, drag: 1.5, bounce: 0.55 - weight * 0.2, bounces: weight < 0.5 ? 2 : 1, life: 0.6 + h(2) * 0.34 };
	});
	around(24, (c, s, h, i) => ({ ...blown(c, s, 4.6 + h(1) * 4.4), vz: 2.4 + h(2) * 2.8, color: i % 3 ? DROPLET : WHITE, kind: STREAK, holdSize: 0.012 + h(3) * 0.012, streak: 0.02, holdPower: 3, gravity: 17.5, drag: 2, bounce: 0.24, bounces: 1, life: 0.42 + h(4) * 0.24 }));
	around(12, (c, s, h, i) => ({ ...blown(c, s, 4 + h(1) * 2.8), vz: 0.35 + h(2) * 0.45, color: i % 3 ? DUST : DROPLET, kind: PUFF, holdSize: 0.22 + h(3) * 0.1, grow: 0.78, holdPower: 0.58, drag: 3.6, life: 0.34 + h(4) * 0.1 }));
	around(10, (c, s, h) => ({ ...blown(c, s, 4.8 + h(1) * 3.6), vz: 2.2 + h(2) * 2.4, cool: EMBER, color: EMBER[0], holdSize: 0.02 + h(3) * 0.02, holdPower: 5, buoy: 8, gravity: 14, drag: 1.8, bounce: 0.5, bounces: 2, life: 0.55 + h(4) * 0.28 }));
}

/** A short blue-white shock, and hot pieces that fly to both sides and bounce, so that the lane ahead is soon clear. */
export function smashHazard(sparks, run, { chain, dive }, calm) {
	const [x, y, z] = [run.x, 1.45, run.y + 1];
	const seed = Math.floor(run.time * 100) * 53 + chain * 17;
	add(sparks, { x, y, z, vx: 1.35, vy: 2, color: WHITE, kind: AURA_GROUND, size: 1.42, streak: 1, life: 0.14, power: 2.6, blast: true, follow: 0.1 });
	for (let i = 0; i < (calm ? 2 : 4); i++) {
		const side = i % 2 ? 1 : -1;
		add(sparks, { x: x + side * 0.48, y, z: z + 0.15, vx: side * (6.2 + (i % 3) * 2.2), vy: 3 + (i % 2) * 2.2, vz: 2 + (i % 3) * 1.2, color: i % 2 ? RUSH : DUST, kind: PUFF, size: 0.15, grow: 0.42, drag: 4.6, life: 0.16, power: 0.42 });
	}
	for (let i = 0; i < (calm ? 8 : 30); i++) {
		const h = (k) => hash(seed + i, k);
		const side = i % 2 ? 1 : -1;
		const ember = i % 4 < 2; // a spark of his flame, or else a glowing piece of what he hit
		add(sparks, {
			x: x + side * (0.22 + h(1) * 0.35), y: y + h(2) * 0.4, z: z + (h(3) - 0.4) * 0.5, vx: side * (5.8 + h(4) * 6.6), vy: 6.5 + h(5) * 7, vz: 1.8 + h(6) * 3.6,
			cool: ember ? EMBER : DEBRIS, kind: i % 3 ? STREAK : SPARK, size: 0.018 + h(7) * 0.018, streak: 0.026, power: 4.3,
			buoy: ember ? 4.5 : 0, gravity: 17, drag: 2 + h(8), along: 0.6, bounce: 0.5, bounces: 2, life: 0.34 + h(9) * 0.2,
		});
	}
	// A longer chain earns a bigger headline, with a warm accent at the sixth smash.
	const size = 44 + Math.min(chain, 6) * 1.5;
	say(sparks, [run.x, 0, run.y + 2.5], (dive ? 'DIVE ' : '') + (chain > 1 ? `SMASH x${chain}` : 'SMASH!'), chain >= 6 ? '#fff0a0' : '#ffffff', size);
}

/** Understated ovoid hex-lattice energy dome: clear centre, subtle edge facets & slow specular sweep, faded into the road below. */
export function drawShield(sprites, x, z, power, time) {
	if (power <= 0.01) return;
	const hum = 0.94 + 0.06 * Math.sin(time * 6.5); // ~1.0 Hz subtle hum
	sprites.loose([x, 0.02, z + 1.02, 0.88], [1.28, time * 0.4, 0, SHIELD_SHELL], SHIELD_TINT, power * 0.85 * hum);
}

/** 4 silky-smooth curved magenta-pink filaments (14 segments each) flowing from sides and ahead into Wonton's backpack. */
export function drawMagnet(sprites, x, z, power, time) {
	if (power <= 0.01) return;
	const pack = [x, -0.16, z + 0.94];
	const strands = 4;
	const segs = 14;
	const origins = [
		[-1.65, 0.45, 0.72, -0.75],
		[1.65, 0.45, 0.72, 0.75],
		[-1.12, 1.35, 1.18, -0.45],
		[1.12, 1.35, 1.18, 0.45],
	];
	for (let i = 0; i < strands; i++) {
		const [ox, oy, oz, bendX] = origins[i];
		const sway = Math.sin(time * 2.1 + i * 1.7) * 0.16;
		const p0 = [pack[0] + ox, pack[1] + oy, z + oz + sway * 0.6];
		const p1 = [pack[0] + ox * 0.52 + bendX * 0.32, pack[1] + oy * 0.72 + 0.28, z + oz * 0.78 + 0.24 + sway];
		const p2 = [pack[0] + ox * 0.16, pack[1] + oy * 0.24 - 0.12, pack[2] + 0.14 - sway * 0.3];
		const p3 = pack;
		const bez = (t) => {
			const m = 1 - t;
			return [0, 1, 2].map((k) => m * m * m * p0[k] + 3 * m * m * t * p1[k] + 3 * m * t * t * p2[k] + t * t * t * p3[k]);
		};
		for (let s = 0; s < segs; s++) {
			const u0 = s / segs;
			const u1 = (s + 1) / segs;
			const a = bez(u0);
			const b = bez(u1);
			// Thick at outer intake head (u -> 0), finely tapered into the backpack tail (u -> 1), with soft light flowing inward.
			const width = 0.036 * (1 - u0 * 0.68);
			const flow = 0.42 + 0.58 * (0.5 + 0.5 * Math.sin(u0 * 7.5 - time * 9.0 + i * 1.8));
			const env = Math.sin(u0 * Math.PI) * 0.75 + 0.25;
			const col = flow > 0.8 ? MAGNET_HOT : MAGNET_TINT;
			sprites.loose([...a, width], [b[0] - a[0], b[1] - a[1], b[2] - a[2], STREAK], col, power * flow * env * 1.1);
		}
	}
}

/** Tumbling pale-cyan hex shield facets flying backward/sideways along the impact direction, gone in <= 0.34s (no fog, no forward occlusion). */
export function breakShield(sparks, run) {
	const cx = run.x;
	const cz = run.y + 1.02;
	for (let i = 0; i < 14; i++) {
		const ang = (i / 14) * Math.PI * 2;
		const side = Math.cos(ang);
		const up = Math.sin(ang);
		add(sparks, {
			x: cx + side * 0.58,
			y: 0.05 + up * 0.12,
			z: Math.max(0.22, cz + up * 0.68),
			vx: side * (4.2 + (i % 3) * 1.8),
			vy: -3.2 - (i % 4) * 1.8,
			vz: 1.2 + up * 2.2 + (i % 3) * 0.6,
			color: i % 3 === 0 ? WHITE : SHIELD_TINT,
			kind: SHIELD_SHARD,
			size: 0.11 + (i % 3) * 0.03,
			streak: 1,
			gravity: 11,
			drag: 2.2,
			life: 0.26 + (i % 3) * 0.035,
			power: 2.1,
		});
	}
}
