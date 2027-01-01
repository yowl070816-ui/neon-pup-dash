// What stands along the street this frame: shops, towers, hazards, boxes and their light on the road.
import { Body, Box, ContactMaterial, Material, Plane, SAPBroadphase, Vec3, World } from '../lib/cannon-es.min.js';
import { AIM, CREW, GRAB_SECONDS, LANE_WIDTH, LIFT_SECONDS, PLOT, SHOP_KINDS, THROW_SECONDS, hash, shopAt } from './dodgeThrowSmash.js';
import { BOARD, DANGER, DOOR, RUSH, SNACK, linear } from './palette.js';
import { plus, turnAbout, turnTimes, turned, writeRows } from './gl.js';

const WALL = 6.2;
const CURB_X = 3.84;
const CURB_H = 0.15;
const FAR = 128;
const MAX_RIGID_BODIES = 24;
const RIGID_GRAVITY = -26;
const RIGID_STEP = 1 / 120;
const RIGID_LIFE = 2.6;
const WAY_NAMES = new Set(['jumpSign', 'slideSign']);
/** Where along its front each kind of shop has its street lamp, and how far that stands from the wall. */
export const LAMPS = [5.2, 5.0, 3.6, 5.4, 4.7, 5.0];
const LAMP_OUT = 2.05;
/** From this mass on, what is thrown aside breaks what it meets. */
const BREAKS = 2.5;
/** Where the owls wait: eight stalls, one after the other. Each owl has a hat to go with its own. */
export const STALLS = ['window', 'noodles', 'nest', 'tea', 'arcade', 'lantern', 'pagoda', 'letterbox'];
export const STANDING = [
	...STALLS, ...STALLS.map((stall) => stall + 'Hat'), ...STALLS.map((stall) => stall + 'Sign'),
	'box', 'skyStar', 'powerMagnet', 'powerShield', 'powerDouble', 'owl', 'feather0', 'feather1', 'feather2', 'jumpSign', 'slideSign', 'ramp',
	'low', 'cone', 'coneEyes',
	'high', 'snakeHead', 'forkedTongue', 'coils', 'lowerJaw',
	'chaser', 'chaserJaw', 'truck', 'truckJaw', 'noseRing', 'bullPupil', 'bullLens',
	'cart', 'tentacle', 'wok', 'cyberLink', 'cyberGrip',
	'scooter', 'leftWing', 'rightWing', 'waspTail',
	'drone', 'glare', 'blink', 'laugh', 'roar', 'impeller',
	'beam', 'boom', 'post', 'beacon', 'surge',
	'basket', 'bun', 'steamerLid',
	'crab', 'jaw', 'steelJaw', 'crabLeg', 'crabEyeL', 'crabEyeR',
	'claw', 'prong', 'iris',
	'roller', 'rollerFace', 'rollerBrow', 'looseNori',
];

/** A growing list of instances: 20 numbers each (three matrix rows, two tints). */
export class Instances {
	constructor(room = 32) {
		this.data = new Float32Array(room * 20);
		this.count = 0;
	}

	clear() {
		this.count = 0;
	}

	next() {
		if ((this.count + 1) * 20 > this.data.length) {
			const more = new Float32Array(this.data.length * 2);
			more.set(this.data);
			this.data = more;
		}
		return 20 * this.count++;
	}

	tint(at, a, aw, b = [0, 0, 0], bw = 0) {
		this.data.set([...a, aw, ...b, bw], at + 12);
	}

	place(turn, move, size, a = [1, 1, 1], aw = 1, b = [0, 0, 0], bw = 0) {
		const at = this.next();
		writeRows(this.data, at, turn, move, size);
		this.tint(at, a, aw, b, bw);
	}

	loose(r0, r1, color, share) {
		const at = this.next();
		this.data.set(r0, at);
		this.data.set(r1, at + 4);
		this.tint(at, color, share);
	}
}

const STILL = [0, 0, 0, 1];
export const POWER_COLORS = { magnet: linear('#ff5ad8'), shield: linear('#81edff'), double: SNACK };

/** The windows stand on the kerb, turned a little to whoever comes along the road. */
export const KERB = 4.2;
const facing = (side) => turnAbout([0, 0, 1], -side * 0.6);

/**
 * Every stall's sign has a temper of its own: where it hangs or stands, and how it moves. t: seconds, joy: 1 when its owl was just fed, then less, since: seconds since that.
 * lean: sideways, spin: about itself, lift: up, size.
 */
const SIGNS = {
	window: { at: [0, 0.20, 2.62], move: (t, joy, since) => ({ lean: 0.09 * Math.sin(t * 1.5) + 0.35 * joy * Math.sin(since * 13) }) },
	noodles: { at: [0, 0.06, 3.40], move: (t, joy) => ({ lift: 0.05 + 0.07 * Math.sin(t * 2.6) + 0.26 * joy }) },
	nest: { at: [0, -0.40, 3.62], move: (t, joy, since) => ({ lean: 0.12 * Math.sin(t * 1.9) + 0.6 * joy * Math.sin(since * 9) }) },
	tea: { at: [0, 0.06, 2.70], move: (t, joy, since) => ({ lean: 0.05 * Math.sin(t * 5), size: 1 + 0.025 * Math.sin(t * 10) + 0.16 * joy * Math.sin(since * 16) }) },
	arcade: { at: [0, -0.12, 2.90], move: (t, joy, since) => ({ lift: 0.05 * (Math.floor(t * 2) % 2) + Math.round(3 * joy * Math.abs(Math.sin(since * 10))) * 0.09 }) },
	lantern: { at: [0, 0.18, 2.38], move: (t, joy, since) => ({ lean: 0.035 * Math.sin(t * 1.2) + 0.13 * joy * Math.sin(since * 10) }) },
	pagoda: { at: [0, -0.46, 3.36], move: (t, joy, since) => ({ lean: 0.06 * Math.sin(t * 2.3), spin: since < 0.7 ? Math.PI * 2 * ease(since / 0.7) : 0 }) },
	letterbox: { at: [0, -0.06, 3.12], move: (t, joy, since) => ({ lean: -0.12 + 0.03 * Math.sin(t * 2) + 0.2 * joy * Math.sin(since * 12), size: 0.9, lift: 0.22 * joy * Math.abs(Math.sin(since * 9)) }) },
};

/** Where a snack stands before its owl. y: how far her window still is. */
const counter = (side, y) => plus([side * KERB, y, 1.11], turned(facing(side), [0, -0.12, 0]));

/** Where a thrown snack leaves his paw, just clear of cheek, ear and shoulder. */
const launchAt = (side, hand) => [hand[0] + side * 0.28, hand[1] + 0.18, hand[2] - 0.04];

/** Where a thrown snack is, `late` seconds ago: out of his paw, in a bow through the window. hand: where that paw is. */
export function flightAt({ side, at, age, short }, run, hand, late = 0) {
	const t = Math.max(0, Math.min(1, (age - late - 0.06) / (THROW_SECONDS - 0.06)));
	const from = launchAt(side, hand);
	const to = short ? [side * 4.5, at - run.distance, 0.35] : counter(side, at - run.distance);
	return [0, 1, 2].map((i) => from[i] + (to[i] - from[i]) * t + (i === 2 ? 3.2 * t * (1 - t) : 0));
}

const HINGE = [4.22, 0, 1.54];
const X = [1, 0, 0], Y = [0, 1, 0], Z = [0, 0, 1];
const HALF_PI = Math.PI / 2;

/**
 * How a hazard stands now. The rules only know where it will be when the pup gets there: a scooter
 * outruns the street and may change lanes, a drone hovers, and a barrier is still coming down.
 */
function stance({ kind, lane, from = lane, at }, x, y, time, left) {
	if (kind === 'scooter') {
		const t = ease((left - 0.80) / 0.58);
		const beside = (from - lane) * LANE_WIDTH;
		return [turnAbout([0, 1, 0], beside * t * (1 - t) * 0.8), [x + beside * t, y + Math.min(24, Math.max(0, y)) * 0.35, t * 1.7 + 0.025 * (1 + Math.sin(time * 5 + at))]];
	}
	if (kind === 'drone') {
		const sway = Math.sin(time * 2.2 + at);
		// Bank around the display, not a point on the pavement.
		const turn = turnAbout(Y, sway * 0.047);
		const pivot = [0, 0, 2.26];
		return [turn, plus([x + sway * 0.012, y, 2.34 + Math.sin(time * 4.1 + at) * 0.05], turned(turn, pivot), -1)];
	}
	if (kind === 'boom') {
		// The arm drops like the weight it is, and jumps once in its fork.
		const fall = clamp((1.53 - left) / 0.50), jump = clamp((1.03 - left) / 0.25);
		return [turnAbout(Y, 0.72 * (1 - fall * fall) + 0.045 * Math.sin(Math.PI * jump)), [HINGE[0], y, HINGE[2]]];
	}
	// The engine shakes it, and it shifts from one hind wheel to the other.
	if (kind === 'truck') return [turnAbout(Y, 0.013 * Math.sin(time * 3.1 + at) + 0.004 * Math.sin(time * 27)), [x, y, 0.022 * Math.abs(Math.sin(time * 6.2 + at))]];
	return [STILL, [x, y, 0]];
}

const clamp = (t) => Math.max(0, Math.min(1, t));

/** Slow, fast, slow, from 0 to 1. */
function ease(t) {
	t = clamp(t);
	return t * t * (3 - 2 * t);
}

/**
 * An owl hovering in mid-air: a fast, wide, forward downstroke lifts the body, then a slower, folded upstroke
 * lets it sink. Subtracting cos(t) accelerates the downstroke (~36% of the cycle) and slows the recovery (~64%).
 * Outer feathers lag behind the leading feather so the wing bends like cloth rather than a rigid board.
 */
function hover(time) {
	const beat = time * 13.5;
	const at = (late) => { const t = beat - late; return t - 0.44 * Math.cos(t); };
	const feathers = [0, 0.36, 0.72];
	const wings = () => ({
		raise: feathers.map((late) => -0.10 + 0.72 * Math.cos(at(late))),
		spread: feathers.map((late) => 0.82 + 0.40 * Math.sin(at(late))),
		sweep: feathers.map((late) => 0.08 + 0.34 * Math.sin(at(late))),
	});
	// Lift peaks as the downstroke finishes pushing air; pitch nods gently into the stroke.
	return { wings, lift: -0.048 * Math.cos(at(0.75)), nod: 0.06 * Math.sin(at(0.7)) };
}

/** Five boiler-modded steamers, a boiling bun and its valved lid rattle under steam bursts, tip into the second lane, and shudder on impact. */
function topple(x, y, left, phase, side) {
	const fall = ease((1.5 - left) / 0.56);
	const spread = ease((1.08 - left) / 0.29);
	const steam = ease((2.3 - left) / 0.8);
	const vent = (1 - fall) * Math.max(0, Math.sin(phase * 0.65)) ** 4;
	const rock = Math.sin(phase) * (0.04 + 0.13 * steam) + vent * 0.045 * Math.sin(phase * 3.1);
	const settle = ease((0.88 - left) / 0.14);
	const shudder = settle * Math.exp(-Math.max(0, 0.82 - left) * 5.5) * Math.sin(phase * 1.9);
	const angle = side * (fall * HALF_PI + (1 - fall) * rock + shudder * 0.014);
	const turn = turnAbout(Y, angle);
	const dx = Math.sin(angle), dz = Math.cos(angle);
	const parts = [];
	let bunAt = [x, y, 0];
	for (let i = 0; i < 6; i++) {
		// The bun stands half a metre to each side of its middle, and ends where the second lane does.
		const along = i < 5 ? i * (0.48 + spread * 0.145) : 2.78 + spread * (LANE_WIDTH + 1.8 - 0.5 - 2.78);
		const rattle = (1 - fall) * (0.015 + 0.025 * steam) * Math.sin(phase * 1.6 + i * 1.3);
		const hop = i === 5 ? (1 - fall) * ((0.03 + 0.05 * steam) * Math.max(0, Math.sin(phase * 1.3)) + 0.04 * vent) : 0;
		const at = [x + dx * along - side * spread * 0.9, y, 0.5 * Math.abs(dx) + dz * along + hop];
		if (i < 5) {
			const basketTurn = turnTimes(turn, turnAbout(Z, rattle * 4.5));
			parts.push(['basket', basketTurn, at, 1]);
		} else {
			bunAt = at;
			const bunTilt = side * ((1 - fall) * (rock * 1.25 + 0.07 * steam * Math.sin(phase * 2.1)) + shudder * 0.08);
			parts.push(['bun', turnAbout(Y, bunTilt), at, 1]);
		}
	}
	// The valved lid kicks sharply on pressure-vent bursts, hops as the tower falls, then wobbles atop the settled bun.
	const bounce = (1 - fall) * (0.04 + 0.14 * steam) * Math.abs(Math.sin(phase * 1.15)) + 0.09 * vent;
	const fallHop = 0.28 * fall * (1 - fall);
	const lidTilt = side * ((1 - fall) * (0.14 + 0.26 * steam) * Math.sin(phase * 1.4) + 0.16 * vent * Math.sin(phase * 4.0) + fall * 0.34 + shudder * 0.26);
	const lidAt = [bunAt[0] + side * fall * 0.08, y, bunAt[2] + 0.34 + bounce + fallHop];
	parts.push(['steamerLid', turnAbout(Y, lidTilt), lidAt, 0.92]);
	return parts;
}

/** How far something at y metres turns to look at who is `aside` metres to its right. */
const glance = (aside, y) => Math.max(-0.6, Math.min(0.6, Math.atan2(aside, Math.max(0, y) + 3)));

/** Where a crab's legs begin: across, along, and up. */
const HIPS = [[0.42, 0.42, 0.36], [0.50, 0.88, 0.41], [0.50, 1.36, 0.45]];

/** The crab peeps out, then crawls into its lane on six legs, its eyes on the pup. */
function scuttle(x, y, left, phase, offset, aside) {
	const peek = ease((2.05 - left) / 0.27);
	const move = ease((1.66 - left) / 0.86);
	const stride = Math.sin(phase) * move * (1 - move);
	const cx = x + (offset ? offset * (1 - move) * (1 - 0.14 * peek) : 0.1 * stride);
	const cy = y + stride * 0.24;
	const pieces = [['crab', STILL, [cx, cy, 0], 1]];
	const going = 4 * move * (1 - move);
	const threat = ease((1.05 - left) / 0.25);
	for (const side of [-1, 1]) {
		const stare = turnTimes(turnAbout(Z, glance(aside + x - cx, y)), turnAbout(Y, 0.06 * Math.sin(phase * 0.17 + side)));
		pieces.push([side < 0 ? 'crabEyeL' : 'crabEyeR', stare, [cx + side * 0.25, cy + 0.50, 1.08], 1]);
		HIPS.forEach(([hx, hy, hz], i) => {
			// Neighbours never lift together. Standing, it only drums on the road.
			const own = i * 2.1 + (side > 0 ? Math.PI : 0), step = phase + own;
			const lift = 0.46 * going * Math.max(0, Math.sin(step)) + 0.09 * (1 - going) * Math.max(0, Math.sin(phase * 0.5 + own));
			const turn = turnTimes(turnAbout(Z, 0.22 * going * Math.cos(step)), turnAbout(Y, -side * lift));
			pieces.push(['crabLeg', side < 0 ? turnTimes(turn, turnAbout(Z, Math.PI)) : turn, [cx + side * hx, cy + hy, hz], hz / 0.36]);
		});
		const hinge = [cx + side * 0.755, cy - 0.17, 0.88 + 0.14 * peek * (1 - move)];
		// Both pincers gape when he is near.
		const open = 0.025 + 0.15 * Math.max(threat, Math.max(0, Math.sin(phase + side * 0.8)) ** 2);
		for (const half of [-1, 1]) {
			const mirror = half < 0 ? turnAbout(Z, Math.PI) : STILL;
			// Open towards the centre, keeping the outside shell inside the lane.
			const tilt = half === side ? -0.03 * side : -side * (0.30 + open * 1.65);
			pieces.push([side < 0 ? 'jaw' : 'steelJaw', turnTimes(turnAbout(Y, tilt), mirror), hinge, half === side ? 0.92 : 0.70]);
		}
	}
	return pieces;
}

/** The hydraulic claw hangs, focuses its lens on the courier, drops open in servo steps, and clamps shut. */
function descend(x, y, left, phase, aside) {
	const drop = ease((1.7 - left) / 0.69);
	const close = ease((1.13 - left) / 0.34);
	const hydraulicStep = 0.045 * Math.sin(drop * Math.PI * 3) * (1 - close);
	const z = 2.23 + (1 - drop) * (2.6 + 0.12 * Math.sin(phase));
	const free = ease((left - 0.8) / 0.9);
	const sway = Math.sin(phase) * free;
	const open = Math.max(0, (0.15 + 0.31 * drop + hydraulicStep + 0.10 * free * Math.cos(phase * 2)) * (1 - close));
	const tilt = turnAbout(Y, -0.035 * sway);
	const hook = [x + 0.16 * sway, y, z];
	const gaze = 0.09 * free * Math.sin(phase * 1.6) + 0.13 * (1 - free) * glance(aside, y);
	// Camera iris breathes slightly while scanning, then snaps larger as it locks onto the pup.
	const focus = 0.90 + 0.16 * free * Math.sin(phase * 1.4) + 0.20 * (1 - free);
	const pieces = [
		['claw', tilt, hook, 1],
		['iris', tilt, plus(hook, turned(tilt, [gaze, -0.71, 0.355 + 0.046 * free * Math.cos(phase)])), focus],
	];
	for (const angle of [0, Math.PI, HALF_PI]) {
		const turn = turnTimes(turnAbout(Z, angle), turnAbout(Y, -open));
		const hinge = turned(tilt, [0.5 * Math.cos(angle), 0.5 * Math.sin(angle), 0]);
		pieces.push(['prong', turnTimes(tilt, turn), plus(hook, hinge), 1]);
	}
	return pieces;
}

/** Only the extra travel relative to the pavement rolls the cylinder. */
function roll(x, y, left, phase, time, at) {
	const travel = Math.max(0, y) * 0.28;
	const spin = at - travel / 0.54;
	const free = ease((left - 0.8) / 0.5);
	const center = [x, y + travel, 0.56];
	const face = turnAbout(Y, 0.06 * Math.sin(time * 5.5 + phase) * free);
	const squint = -0.044 + 0.07 * free + 0.006 * Math.sin(spin);
	return [
		['roller', turnAbout(X, spin), center, 1],
		['looseNori', turnAbout(X, spin + 0.018 * Math.sin(spin)), center, 1 + 0.009 * Math.cos(spin)],
		['rollerFace', face, center, 1],
		['rollerBrow', face, plus(center, turned(face, [0, -0.01, squint])), 1],
	];
}

/** Octopus arm link angles: hanging by the counter, waving high, tossing a wok, and flaring wide to block. */
const HANGING = [-0.35, -0.2, 0.1, 0.6, 1.2, 1.8, 2.4, 3.0];
const RAISED = [0.7, 1.15, 2.15, 3.0, 3.4, 3.5, 3.45, 3.35];
const COOKING = [1.85, 2.35, 2.95, 3.55, 4.15, 4.60, 4.85, 4.95];
const BLOCKING = [1.10, 1.55, 2.05, 2.45, 2.75, 2.95, 3.10, 3.20];

/**
 * What moves on a hazard that stands still: [name, turn, place] each, from the hazard's own origin. For looks only, the rules do not know.
 * left: seconds until he is there.
 */
const HABITS = {
	/** Three cones in league: they hop, two and two put their heads together, and when he comes they start, stare and stand still. */
	low(time, at, left, y, aside) {
		const rest = ease((left - 0.80) / 0.5);
		const fright = Math.sin(Math.PI * clamp((1.40 - left) / 0.55));
		const talk = (time * 0.24 + at * 0.13) % 1;
		const pair = talk < 0.5 ? 0 : 1;
		const near = rest * ease(Math.sin(Math.PI * (talk % 0.5) * 2) * 1.6);
		return [0, 1, 2].flatMap((i) => {
			const px = (i - 1) * 0.70, tall = i === 1 ? 1.10 : 0.98;
			const toward = i === pair ? near : i === pair + 1 ? -near : 0;
			const hop = rest * 0.10 * Math.max(0, Math.sin(time * 5.4 + at + i * 2.1)) ** 2 * (1 - Math.abs(toward)) + 0.10 * fright;
			const turn = turnTimes(turnAbout(Y, (1 - i) * 0.05 + 0.15 * toward), turnAbout(X, 0.12 * fright));
			const place = [px, i === 1 ? 0.20 : 0.02, hop];
			const eyes = turnAbout(Z, 0.75 * toward + glance(aside - px, y) * (1 - Math.abs(toward)));
			return [['cone', turn, place, tall], ['coneEyes', turnTimes(turn, eyes), place, tall]];
		});
	},

	/** The bull chews, twice and a rest; its eyes follow him, its ring swings. Close by it opens as wide as it can. */
	truck(time, at, left, y, aside) {
		const near = ease((1.6 - left) / 0.6);
		const beat = (time * 0.62 + at * 0.31) % 1;
		const chew = beat < 0.4 ? Math.abs(Math.sin(beat * 5 * Math.PI)) : 0;
		const drop = (0.02 + 0.12 * chew) * (1 - near) + near * (0.13 + 0.008 * Math.sin(time * 21));
		const look = 0.13 * glance(aside, y) + 0.018 * Math.sin(time * 1.3 + at) * (1 - near);
		return [
			['truckJaw', STILL, [0, 0, -drop]],
			['noseRing', turnAbout(X, 0.30 * Math.sin(time * 4.3 + at)), [0, -0.25, 1.75]],
			['bullPupil', STILL, [look - 0.376, -0.158, 2.180 - 0.03 * near], 1.2],
			// The camera turns in small steps and draws its ring together when it has him.
			['bullLens', STILL, [0.48 + 0.7 * Math.round(look * 60) / 60, -0.140, 2.255 - 0.03 * near], 1.12 - 0.34 * near],
		];
	},

	/** The lamps on the posts go round, and light surges along the beams. */
	beam(time, at) {
		const parts = [-1, 1].map((s) => ['beacon', turnAbout(Z, s * time * 6), [s * 3.62, 0, 1.18]]);
		for (let i = 0; i < 6; i++) {
			const way = (time * 0.7 + at * 0.1 + i * 0.29) % 1;
			parts.push(['surge', STILL, [(i % 3 === 1 ? -1 : 1) * (way - 0.5) * 6, 0, [0.32, 0.58, 0.84][i % 3]], Math.min(1, 9 * way, 9 * (1 - way))]);
		}
		return parts;
	},

	/** Organic right arm tosses the wok while the prosthetic steel left arm waves in servo steps; on approach both lock wide to block. */
	cart(time, at, left = 3, y = 20, aside = 0) {
		const parts = [];
		const alert = ease((1.85 - left) / 0.72);
		const block = ease((1.10 - left) / 0.35);
		const toss = Math.sin(time * 5.2 + at);
		const track = glance(aside, y);
		let grip = [0.60, -0.24, 1.58];
		for (const side of [-1, 1]) {
			const rawWave = ease(0.5 + 0.9 * Math.sin(time * 2.3 + at + side * HALF_PI));
			// Left prosthetic arm moves with crisp servo-stepped detents rather than a soft organic wave.
			const wave = side < 0 ? rawWave + 0.06 * Math.sin(rawWave * Math.PI * 3) : rawWave;
			let x = side * 0.54, z = 1.16, size = 1;
			for (let i = 0; i < 8; i++) {
				const idle = side > 0
					? COOKING[i] + (0.06 + 0.03 * i) * toss
					: HANGING[i] + (RAISED[i] - HANGING[i]) * wave + (0.04 + 0.025 * i) * Math.sin(time * 5.0 + at - i * 0.6);
				const guard = BLOCKING[i] + (side < 0 ? 0.03 * Math.sin(time * 12.0 + at - i) : (0.05 + 0.03 * i) * Math.sin(time * 9.0 + at + side - i * 0.6));
				const spreadPose = RAISED[i] + (guard - RAISED[i]) * block;
				const way = idle + (spreadPose - idle) * alert;
				if (side < 0) {
					const isTip = i === 7;
					const wristTurn = isTip ? turnTimes(turnAbout(Y, -side * way), turnAbout(Z, 0.35 * track + 0.14 * block * Math.sin(time * 10 + at))) : turnAbout(Y, -side * way);
					parts.push([isTip ? 'cyberGrip' : 'cyberLink', wristTurn, [x, -0.13, z], isTip ? size * 1.45 : size]);
				} else {
					parts.push(['tentacle', turnAbout(Y, -side * way), [x, -0.13, z], size]);
				}
				if (side > 0 && i === 6) grip = [x, -0.26, z + 0.08];
				x += side * Math.sin(way) * 0.185 * size;
				z -= Math.cos(way) * 0.185 * size;
				size *= 0.83;
			}
		}
		// While cooking, the wok follows the right tentacle with a crisp flip; on alert it settles neatly onto the griddle.
		const rest = [0.58, 0.28, 1.29];
		const lift = (1 - alert) * 0.12 * Math.max(0, toss);
		const wokPos = [
			grip[0] + (rest[0] - grip[0]) * alert,
			grip[1] + (rest[1] - grip[1]) * alert,
			grip[2] + (rest[2] - grip[2]) * alert + lift,
		];
		const wokTurn = turnTimes(turnAbout(Z, 0.22 * alert), turnAbout(Y, (1 - alert) * (-0.36 * toss)));
		parts.push(['wok', wokTurn, wokPos]);
		return parts;
	},

	/** Beating veined wings accelerate from steel servo drums while the syringe-stinger tail ratchets high and tracks the pup. */
	scooter(time, at, left = 3, y = 20, aside = 0) {
		const sting = ease((1.80 - left) / 0.72);
		const strike = ease((0.95 - left) / 0.25);
		const pulse = Math.sin(time * 4.8 + at);
		const amp = (0.31 + 0.058 * pulse) * (1 + 0.26 * sting);
		const flap = 0.05 + 0.06 * sting + amp * Math.sin(time * 39 + at + 0.7 * pulse);
		const ratchet = 0.055 * Math.sin(sting * Math.PI * 2);
		const curl = 0.06 * Math.sin(time * 4.2 + at) + 0.60 * sting + ratchet + 0.28 * strike + (0.04 + 0.05 * strike) * Math.sin(time * 16 + at);
		const tailTurn = turnTimes(turnAbout(Z, 0.22 * sting * glance(aside, y)), turnAbout(X, curl));
		return [
			['leftWing', turnAbout(Y, flap), [-0.12, 0.016, 0.77]],
			['rightWing', turnAbout(Y, -flap), [0.12, 0.016, 0.77]],
			['waspTail', tailTurn, [0, 0.28, 0.72]],
		];
	},

	/** The cyber-spined snake locks onto him with a servo head snap, opens its hydraulic carbon jaw, and flicks its electrode tongue. */
	high(time, at, left, y, aside) {
		const breathe = Math.sin(time * 2.1 + at);
		const alert = ease((1.76 - left) / 0.44);
		const strike = ease((1.26 - left) / 0.46);
		const coil = alert - strike;
		const servoSnap = 0.045 * Math.sin(alert * Math.PI * 3) * (1 - strike);
		const yaw = 0.22 * Math.sin(time * 1.7 + at) * (1 - alert) + 0.65 * alert * glance(aside, y) + servoSnap;
		const turn = turnTimes(turnAbout(Z, yaw), turnAbout(Y, 0.09 * breathe * (1 - strike)));
		const head = [0.42, -0.33 + 0.055 * coil - 0.12 * strike, 1.95 + 0.07 * coil + 0.026 * breathe];
		const gape = 0.12 + 0.58 * strike + 0.06 * Math.sin(strike * Math.PI * 2) + 0.06 * breathe;
		const parts = [
			['coils', STILL, [0, 0, 0.026 * breathe + 0.025 * coil]],
			['snakeHead', turn, head],
			['lowerJaw', turnTimes(turn, turnAbout(X, gape)), plus(head, turned(turn, [0, -0.02, -0.095]))],
		];
		const out = (0.40 + 0.52 * strike) * ease(0.4 + 0.74 * Math.sin(time * 11 + at));
		if (out > 0.02) parts.push(['forkedTongue', turnTimes(turn, turnAbout(X, -0.42)), plus(head, turned(turn, [0, -0.29, -0.15])), out]);
		return parts;
	},

	/** It glares, blinks, laughs at him, and roars in the last second. */
	drone(time, at, left) {
		const beat = (time * 0.42 + at * 0.29) % 1;
		const lock = ease((1.64 - left) / 0.61);
		const mood = left < 0.94 ? 'roar' : left < 1.52 ? 'glare' : beat > 0.62 ? 'laugh' : beat > 0.52 ? 'blink' : 'glare';
		const scan = 0.026 * Math.sin(time * 4 + at) * (1 - lock);
		const lift = 0.025 * Math.sin(Math.PI * ease((1.05 - left) / 0.29));
		const spin = time * 14 + at + 2.4 * lock;
		return [
			[mood, STILL, [scan, -0.38, 2.26 + lift]],
			['impeller', turnAbout(Z, spin), [-0.74, 0.03, 2.39]],
			['impeller', turnAbout(Z, -spin), [0.74, 0.03, 2.39]],
		];
	},
};

/** The title: the whole truck right beside him, its open mouth about to close on the snack in his paw. */
export const LURKER = {
	wide: { at: [0.9, 1.05, 0.40], size: 0.74, yaw: -0.3 },
	tall: { at: [0.75, 2.4, 0.5], size: 1.1, yaw: -0.15 },
};
/** How large the truck under him is, and how high its head. */
export const THRONE = { size: 0.8, high: 2.46 };

/** Who comes to thank him: the hat, the place by his head or over his left and right paw, the size. */
const CUSTOMERS = [
	['noodles', [1.05, 0.3, -0.85], 0.8],
	['letterbox', [0.12, 0.05, 0.24], 0.62],
	['pagoda', [0, 0.05, 0.26], 0.62],
];

/** Where a hazard wears its way out: [sign, size, places from its own origin]. It is seated again before he is there. */
const WAY_SIGNS = {
	low: ['jumpSign', 1, [[0, -0.44, 0.42]]],
	high: ['slideSign', 1.48, [[-0.44, -0.06, 2.14]]],
	drone: ['slideSign', 0.94, [[0, -0.38, 1.61]]],
	claw: ['slideSign', 1.05, [[0, -0.34, 1.14]]],
	boom: ['slideSign', 1.2, [[-6.52, -0.07, 0.60], [-4.22, -0.07, 0.60], [-1.92, -0.07, 0.60]]],
};
/** Far off, a sign is more than twice its size, so it reads as large as it will from near. */
const farness = (y) => ease((y - 12) / 26);

/** Every piece of a hazard and its sign. */
export function piecesOf(thing, y, time, speed, pupX = 0) {
	const pieces = bodyOf(thing, y, time, speed, pupX);
	const worn = WAY_SIGNS[thing.kind];
	if (!worn) return pieces;
	const [name, size, places] = worn;
	const [, turn, pos] = pieces[0];
	// A large one needs less of it.
	const seen = size + farness(y) * (1.35 - 0.25 * size);
	for (const [px, py, pz] of places) {
		const lift = thing.kind === 'low' ? (seen - size) * 0.285 : 0;
		// A barrier swings down, its arrows never turn.
		pieces.push([name, thing.kind === 'boom' ? STILL : turn, plus(pos, turned(turn, [px, py, pz + lift])), seen]);
	}
	return pieces;
}

/**
 * What a hazard is made of, y metres before him: [name, turn, place, size] each. x to the right, y up the road, z up from it.
 * All of it is where the rules say at the latest 0.75 seconds before he meets it, at that speed.
 */
function bodyOf(thing, y, time, speed, pupX = 0) {
	const { kind, lane, at, from = lane } = thing;
	const x = lane * LANE_WIDTH;
	const left = y / Math.max(1, speed);
	// Adjacent actors share an arrival time but have independent gestures.
	const phase = at + lane * 2.17;
	if (kind === 'steamer') return topple(x, y, left, time * 9 + phase, Math.sign(thing.span - lane));
	if (kind === 'crab') return scuttle(x, y, left, time * 14 + phase, (from - lane) * LANE_WIDTH, pupX - x);
	if (kind === 'claw') return descend(x, y, left, time * 3 + phase, pupX - x);
	if (kind === 'roller') return roll(x, y, left, phase, time, at);
	const [turn, pos] = stance(thing, x, y, time + lane * 0.31, left);
	const size = kind === 'scooter' ? 1.12 : 1;
	const pieces = [[kind, turn, pos, size]];
	for (const [name, own, from, share = 1] of HABITS[kind]?.(time, phase, left, y, pupX - x) ?? []) {
		pieces.push([name, turnTimes(turn, own), plus(pos, turned(turn, from), size), size * share]);
	}
	if (kind === 'boom') pieces.push(['post', STILL, [0, y, 0], 1], ['beacon', turnAbout(Z, time * 6), [HINGE[0], y + 0.24, 1.95], 1.05]);
	return pieces;
}

/** Split a smashed hazard into welded or multi-piece rigid-body definitions. */
function rigidSpecsOf(thing, hit) {
	const raw = piecesOf(thing, hit.ahead, hit.time, thing.pace, hit.pupX ?? 0).filter(([name]) => !WAY_NAMES.has(name));
	if (!raw.length) return [];
	const { kind } = thing;
	if (kind === 'truck') return [{ pieces: raw, mass: 18, heavy: true }];
	if (kind === 'cart') {
		const main = [], loose = [];
		let detached = 0;
		for (const piece of raw) {
			if (piece[0] === 'wok') loose.push({ pieces: [piece], mass: 1.4, heavy: false, boostUp: 3.4 });
			else if ((piece[0] === 'cyberGrip' || piece[0] === 'tentacle') && detached < 2) {
				detached += 1;
				loose.push({ pieces: [piece], mass: 1.1, heavy: false, boostUp: 2.2 });
			} else main.push(piece);
		}
		return [{ pieces: main, mass: 11, heavy: true }, ...loose];
	}
	if (kind === 'steamer') {
		return raw.map((piece) => {
			const name = piece[0];
			if (name === 'steamerLid') return { pieces: [piece], mass: 0.9, heavy: false, boostUp: 3.2 };
			if (name === 'bun') return { pieces: [piece], mass: 1.4, heavy: false, boostUp: 2.0 };
			return { pieces: [piece], mass: 2.1, heavy: false };
		});
	}
	if (kind === 'crab') {
		const main = [], leftJaw = [], rightJaw = [], looseLegs = [];
		for (const piece of raw) {
			if (piece[0] === 'jaw') leftJaw.push(piece);
			else if (piece[0] === 'steelJaw') rightJaw.push(piece);
			else if (piece[0] === 'crabLeg' && looseLegs.length < 2) looseLegs.push(piece);
			else main.push(piece);
		}
		const out = [{ pieces: main, mass: 6.8, heavy: true }];
		if (leftJaw.length) out.push({ pieces: leftJaw, mass: 1.7, heavy: false, boostUp: 1.8 });
		if (rightJaw.length) out.push({ pieces: rightJaw, mass: 1.7, heavy: false, boostUp: 2.1 });
		for (const leg of looseLegs) out.push({ pieces: [leg], mass: 0.95, heavy: false, boostUp: 2.6 });
		return out;
	}
	if (kind === 'low') {
		const out = [];
		for (let i = 0; i < raw.length; i++) {
			if (raw[i][0] !== 'cone') continue;
			const pair = raw[i + 1]?.[0] === 'coneEyes' ? [raw[i], raw[i + 1]] : [raw[i]];
			out.push({ pieces: pair, mass: 1.4, heavy: false });
		}
		return out.length ? out : [{ pieces: raw, mass: 2.0, heavy: false }];
	}
	if (kind === 'high') {
		const main = [], head = [];
		for (const piece of raw) {
			if (piece[0] === 'snakeHead' || piece[0] === 'lowerJaw' || piece[0] === 'forkedTongue') head.push(piece);
			else main.push(piece);
		}
		const out = [{ pieces: main.length ? main : raw, mass: 5.8, heavy: false }];
		if (head.length) out.push({ pieces: head, mass: 2.0, heavy: false, boostUp: 2.2 });
		return out;
	}
	if (kind === 'claw') {
		const main = [], prongs = [];
		for (const piece of raw) {
			if (piece[0] === 'prong') prongs.push(piece);
			else main.push(piece);
		}
		const out = [{ pieces: main.length ? main : raw, mass: 4.4, heavy: false }];
		for (const prong of prongs) out.push({ pieces: [prong], mass: 1.1, heavy: false, boostUp: 1.5 });
		return out;
	}
	if (kind === 'scooter') return [{ pieces: raw, mass: 2.8, heavy: false }];
	if (kind === 'drone') return [{ pieces: raw, mass: 2.1, heavy: false }];
	if (kind === 'roller') return [{ pieces: raw, mass: 3.8, heavy: false }];
	return [{ pieces: raw, mass: 2.6, heavy: false }];
}

/** The box round some pieces as they stand now: its middle and half its size. */
function boxRound(pieces, boxes) {
	const low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
	for (const [name, stood, at, size] of pieces) {
		for (let i = 0; i < 8; i++) {
			const corner = plus(at, turned(stood, [0, 1, 2].map((k) => boxes[name][(i >> k) & 1][k])), size);
			for (let k = 0; k < 3; k++) {
				low[k] = Math.min(low[k], corner[k]);
				high[k] = Math.max(high[k], corner[k]);
			}
		}
	}
	return [low.map((v, k) => (v + high[k]) / 2), low.map((v, k) => Math.max(0.06, (high[k] - v) / 2))];
}

/** How far the lowest corner of a body has gone into the road or the pavement beside it. */
function sunk({ position, quaternion: q, shapes: [{ halfExtents }] }) {
	const half = halfExtents.toArray();
	const corners = Array.from({ length: 8 }, (_, i) => turned([q.x, q.y, q.z, q.w], half.map((v, k) => ((i >> k) & 1 ? v : -v))));
	const out = Math.sign(position.x) * CURB_X - position.x;
	const onPavement = (x) => Math.abs(position.x + x) >= CURB_X;
	let deep = 0;
	corners.forEach(([x, , z], i) => {
		deep = Math.max(deep, (onPavement(x) ? CURB_H : 0) - position.z - z);
		// An edge may lie across the kerb with neither end on it.
		for (const k of [1, 2, 4]) {
			const [far, , high] = corners[i | k];
			if (onPavement(x) !== onPavement(far)) deep = Math.max(deep, CURB_H - position.z - z - (high - z) * (out - x) / (far - x));
		}
	});
	return deep;
}

/** 3D rigid-body simulator backed by cannon-es: road, raised curbs, shop walls, and max-24 active debris bodies. */
function createRigidWorld(boxes, spans) {
	const world = new World({ gravity: new Vec3(0, 0, RIGID_GRAVITY), allowSleep: true });
	world.broadphase = new SAPBroadphase(world);
	world.solver.iterations = 5;

	const GROUP_WORLD = 1;
	const GROUP_DEBRIS = 2;

	const roadMat = new Material('road');
	const curbMat = new Material('curb');
	const wallMat = new Material('wall');
	const heavyMat = new Material('heavy');
	const lightMat = new Material('light');

	const addContact = (a, b, friction, restitution) => {
		world.addContactMaterial(new ContactMaterial(a, b, { friction, restitution, contactEquationStiffness: 1e6, contactEquationRelaxation: 4 }));
	};
	// Rain-slicked asphalt & wet storefronts: crisp bounces and skidding tumbles without pole-vaulting at 30+ m/s.
	addContact(heavyMat, roadMat, 0.26, 0.16);
	addContact(lightMat, roadMat, 0.22, 0.42);
	addContact(heavyMat, curbMat, 0.24, 0.18);
	addContact(lightMat, curbMat, 0.20, 0.36);
	addContact(heavyMat, wallMat, 0.22, 0.22);
	addContact(lightMat, wallMat, 0.18, 0.28);

	// Road plane at z = 0 (normal +Z).
	const road = new Body({ mass: 0, material: roadMat, collisionFilterGroup: GROUP_WORLD, collisionFilterMask: GROUP_DEBRIS });
	road.addShape(new Plane());
	road.userData = { tag: 'road' };
	world.addBody(road);

	// Shopfront walls at x = ±WALL, facing inward.
	for (const side of [-1, 1]) {
		const wall = new Body({ mass: 0, material: wallMat, position: new Vec3(side * WALL, 0, 0), collisionFilterGroup: GROUP_WORLD, collisionFilterMask: GROUP_DEBRIS });
		wall.quaternion.setFromAxisAngle(new Vec3(0, 1, 0), -side * HALF_PI);
		wall.addShape(new Plane());
		wall.userData = { tag: 'wall', side };
		world.addBody(wall);
	}

	// Raised sidewalks (|x| in [CURB_X, WALL], z in [0, CURB_H]) spanning the full run distance.
	const curbHalfW = (WALL - CURB_X) / 2;
	const curbMidX = (WALL + CURB_X) / 2;
	for (const side of [-1, 1]) {
		const curb = new Body({ mass: 0, material: curbMat, position: new Vec3(side * curbMidX, 2000, CURB_H / 2), collisionFilterGroup: GROUP_WORLD, collisionFilterMask: GROUP_DEBRIS });
		curb.addShape(new Box(new Vec3(curbHalfW, 2600, CURB_H / 2)));
		curb.userData = { tag: 'curb', side };
		world.addBody(curb);
	}

	const bodies = [], dents = [], broken = [];
	let curRun = null;
	let curSplashes = null;
	let curOnImpact = null;

	function evictOldest() {
		const old = bodies.shift();
		if (old) world.removeBody(old.body);
	}

	function spawn(thing, hit, run) {
		const specs = rigidSpecsOf(thing, hit);
		const runDist0 = (hit.worldY ?? thing.at) - hit.ahead;
		const pupSpeed = hit.pupSpeed ?? run.speed;
		const side = hit.side || 1;
		const laneOff = Math.max(-1.2, Math.min(1.2, (thing.lane * LANE_WIDTH - (hit.pupX ?? run.x)) / 2.3));

		specs.forEach((spec, idx) => {
			while (bodies.length >= MAX_RIGID_BODIES) evictOldest();
			const [middle, half] = boxRound(spec.pieces, boxes);
			const cx = Math.max(-WALL + half[0] + 0.08, Math.min(WALL - half[0] - 0.08, middle[0]));
			const cy = middle[1] + runDist0;
			const minZ = (Math.abs(cx) >= CURB_X - half[0] ? CURB_H : 0) + half[2] + 0.14;
			const cz = Math.max(minZ, middle[2] + 0.12);

			const r1 = hash(thing.at + idx * 13.7, 31) - 0.5;
			const r2 = hash(thing.at + idx * 19.3, 53) - 0.5;
			const r3 = hash(thing.at + idx * 29.1, 79) - 0.5;
			const heavy = spec.heavy;
			const airborne = cz > 1.85;
			// Multi-lane hazards (e.g. steamer) split outward toward each piece's nearer sidewalk so no piece crosses the center lane.
			const pieceSide = thing.span !== undefined && Math.abs(cx) > 0.45 ? Math.sign(cx) : side;

			// Push strongly outward so all three driving lanes clear within 0.4 s while arcing ahead into view.
			const outSpeed = (heavy ? 11.4 : 13.4) + Math.abs(r1) * (heavy ? 2.0 : 3.4) + Math.abs(laneOff) * 1.4;
			const vx = pieceSide * outSpeed + (specs.length > 1 ? pieceSide * (idx % 3) * 0.8 : 0);
			const vy = pupSpeed + (heavy ? 8.8 : 11.4) + r2 * (heavy ? 2.4 : 4.2) + (hit.dive ? 3.8 : 0);
			const vz = (half[2] > 3 ? -1.5 : airborne ? 1.6 : heavy ? 4 : 7.4) + (spec.boostUp ?? 0) * 0.5 + r3 * (heavy ? 0.9 : 2.0) + (hit.dive ? 1 : 0);

			const spinBase = heavy ? 1.7 : 7.6;
			// What is long rolls over its side. End over end it would dig its nose into the road.
			const long = Math.min(1, 1.1 / half[1]), tall = Math.min(1, 1.9 / half[2]);
			const body = new Body({
				mass: spec.mass,
				material: heavy ? heavyMat : lightMat,
				collisionFilterGroup: GROUP_DEBRIS,
				collisionFilterMask: GROUP_WORLD,
				position: new Vec3(cx, cy, cz),
				velocity: new Vec3(vx, vy, vz),
				angularVelocity: new Vec3(-spinBase * (0.45 + Math.abs(r1) * 0.35) * long * tall, pieceSide * spinBase * (0.85 + Math.abs(r2) * 0.5) * tall, pieceSide * spinBase * (0.4 + r3 * 0.6) * long),
				// A tall thing that tips sideways would lie across the lanes.
				angularFactor: half[2] > 3 ? new Vec3(1, 0, 0) : new Vec3(1, 1, 1),
				linearDamping: heavy ? 0.14 : 0.16,
				angularDamping: heavy ? 0.22 : 0.10,
				sleepSpeedLimit: 0.35,
				sleepTimeLimit: 0.45,
			});
			body.addShape(new Box(new Vec3(half[0], half[1], half[2])));

			const localPieces = spec.pieces.map(([name, stood, at, size]) => ({
				name,
				stood,
				off: plus(at, middle, -1),
				size,
			}));

			const entry = {
				body,
				pieces: localPieces,
				kind: thing.kind,
				heavy,
				side: pieceSide,
				age: 0,
				wallBounces: 0,
				groundHits: 0,
				lastWallHit: -1,
				lastGroundHit: -1,
				rise: vz,
			};

			body.addEventListener('collide', (e) => {
				const tag = e.body?.userData?.tag;
				if (!tag) return;
				const impact = Math.abs(e.contact.getImpactVelocityAlongNormal());
				if (impact < 1.8) return;
				const pan = Math.max(-1, Math.min(1, body.position.x / 5.6));
				if (tag === 'wall') {
					entry.wallBounces += 1;
					if (entry.age - entry.lastWallHit > 0.12) {
						entry.lastWallHit = entry.age;
						curOnImpact?.(body.mass, impact, pan, true);
					}
				} else if (tag === 'road' || tag === 'curb') {
					if (entry.age - entry.lastGroundHit > 0.12) {
						entry.lastGroundHit = entry.age;
						entry.groundHits += 1;
						const yRel = curRun ? body.position.y - curRun.distance : 0;
						if (curSplashes && impact > 2.2 && yRel > -4 && yRel < 45 && Math.abs(body.position.x) < 5.6) {
							const strength = Math.max(0.18, Math.min(1, (impact * Math.sqrt(body.mass)) / 22));
							if (curSplashes.length >= 32) curSplashes.shift();
							curSplashes.push({ x: Math.max(-3.75, Math.min(3.75, body.position.x)), y: yRel, strength });
						}
						curOnImpact?.(body.mass, impact, pan, false);
					}
				}
			});

			world.addBody(body);
			bodies.push(entry);
		});
	}

	/** A street lamp breaks off its foot and flies ahead of what hit it, turning end over end. */
	function snap(kind, side, at, by) {
		while (bodies.length >= MAX_RIGID_BODIES) evictOldest();
		const stood = turnAbout([0, 0, 1], side > 0 ? 0 : Math.PI);
		const from = [side * WALL, at - side * LAMPS[kind], 0];
		const [middle, half] = boxRound([['lamp' + kind, stood, from, 1]], boxes);
		const body = new Body({
			mass: 2.2,
			material: lightMat,
			collisionFilterGroup: GROUP_DEBRIS,
			collisionFilterMask: GROUP_WORLD,
			position: new Vec3(...middle),
			velocity: new Vec3(side * 8, by.velocity.y + 4, 4),
			angularVelocity: new Vec3(3.4, 0, 0),
			angularFactor: new Vec3(1, 0, 0),
			linearDamping: 0.16,
			angularDamping: 0.1,
		});
		body.addShape(new Box(new Vec3(...half)));
		by.velocity.scale(by.mass / (by.mass + 3), by.velocity);
		world.addBody(body);
		bodies.push({ body, pieces: [{ name: 'lamp' + kind, stood, off: plus(from, middle, -1), size: 1 }], kind: 'lamp', heavy: false, side, age: 0, wallBounces: 0, groundHits: 0, lastWallHit: -1, lastGroundHit: -1, rise: 4 });
		curOnImpact?.(9, 14, side * 0.7, true);
	}

	/** Whatever stands before the shops gives way to a heavy thing, before that is inside it. */
	function smash(entry, low, high, dt) {
		const { body, side } = entry;
		const reach = side > 0 ? high.x : -low.x;
		if (reach < CURB_X || entry.kind === 'lamp' || body.mass < BREAKS) return;
		const on = Math.max(0, body.velocity.y * dt), from = low.y, to = high.y + on;
		for (let plot = Math.floor(from / PLOT); plot <= Math.floor(to / PLOT); plot++) {
			const kind = shopAt(plot, side), at = side > 0 ? plot * PLOT + LAMPS[kind] : (plot + 1) * PLOT - LAMPS[kind];
			if (reach > WALL - LAMP_OUT - 0.1 && low.z < 4.4 && from < at + 0.1 && to > at - 0.1 && !dents.some((dent) => dent.from === at && dent.to === at && dent.x === side)) {
				dents.push({ x: side, from: at, to: at });
				broken.push([kind, side, at, body]);
			}
		}
		if (reach < WALL - 3) return;
		if (!entry.dent) dents.push(entry.dent = { x: side, from, to, top: 0 });
		const { dent } = entry;
		dent.x = side * Math.min(WALL - 0.12, Math.max(Math.abs(dent.x), reach));
		dent.from = Math.min(dent.from, from);
		dent.to = Math.max(dent.to, to);
		dent.top = Math.max(dent.top, high.z);
		// An awning comes down whole.
		for (let plot = Math.floor(from / PLOT); plot <= Math.floor(to / PLOT); plot++) {
			for (const span of spans[shopAt(plot, side)]) {
				const [a, b] = span.map((v) => (side > 0 ? plot * PLOT + v : (plot + 1) * PLOT - v)).sort((m, n) => m - n);
				if (a < to && b > from) {
					dent.from = Math.min(dent.from, a - 0.05);
					dent.to = Math.max(dent.to, b + 0.05);
				}
			}
		}
	}

	return {
		bodies,
		dents,
		clear() {
			dents.length = 0;
			for (const entry of bodies) world.removeBody(entry.body);
			bodies.length = 0;
		},
		step(hits, run, dt, splashes, onImpact) {
			if (!run) return;
			for (const [thing, hit] of hits) {
				if (hit.spawned) continue;
				hit.spawned = true;
				if (!thing.wide) spawn(thing, hit, run);
			}
			while (dents.length && (dents.length > 12 || dents[0].to < run.distance - 9)) dents.shift();
			// Zero physics work when no dynamic rigid bodies are active.
			if (bodies.length === 0) return;
			curRun = run;
			curSplashes = splashes;
			curOnImpact = onImpact;
			const stepDt = Math.min(0.05, Math.max(0, dt));
			if (stepDt > 0) world.step(RIGID_STEP, stepDt, 6);
			for (let i = bodies.length - 1; i >= 0; i--) {
				const entry = bodies[i];
				entry.age += stepDt;
				// Nothing comes back over the lanes, and what a kerb or a wall throws up again stays low.
				const { body, side, heavy } = entry;
				const { velocity } = body;
				if (Math.sign(velocity.x) === -side) velocity.x = -side * Math.min(Math.abs(velocity.x), Math.abs(body.position.x) < CURB_X + 0.6 ? 0 : 0.8);
				if (velocity.z > entry.rise) velocity.z = Math.max(entry.rise, Math.min(velocity.z, heavy ? 3.4 : 4.6));
				entry.rise = velocity.z;
				// However hard it comes down, no corner goes into the road or a wall.
				body.updateAABB();
				const { lowerBound: low, upperBound: high } = body.aabb;
				const back = Math.max(0, -WALL - low.x) - Math.max(0, high.x - WALL);
				body.position.x += back;
				if (back && Math.sign(body.velocity.x) !== Math.sign(back)) {
					body.velocity.x *= -0.15;
					body.angularVelocity.scale(0.75, body.angularVelocity);
				}
				if (low.z < CURB_H) body.position.z += sunk(body);
				smash(entry, low, high, stepDt);
				body.aabbNeedsUpdate = true;
				const yRel = body.position.y - run.distance;
				if (entry.age > RIGID_LIFE || yRel < -7) {
					world.removeBody(body);
					bodies.splice(i, 1);
				}
			}
			for (const lamp of broken.splice(0)) snap(...lamp);
		},
	};
}

export function createStreet(boxes, spans) {
	const [shops, pools] = [0, 1].map(() => Array.from({ length: SHOP_KINDS }, () => new Instances(8)));
	const things = Object.fromEntries([...STANDING, 'lanterns', 'airship', 'gate', 'name0', 'name1', 'name2', 'name3', 'name4', 'name5', ...LAMPS.map((_, i) => 'lamp' + i)].map((kind) => [kind, new Instances(16)]));
	const dented = new Float32Array(48);
	let shown = null;
	const towers = new Instances(64);
	const lamps = new Instances(48);
	const flock = { run: null, time: -1, beat: 0, carrying: false, roster: [], fleeing: [], seen: new Set() };
	/** Pictures of light over the pavements, by the thing each is a picture of. */
	const holos = Object.fromEntries(['holoBowl', 'holoCup', 'holoPup', 'owl', 'feather0', 'feather1', 'feather2'].map((name) => [name, new Instances(8)]));

	function glowOnRoad(x, y, wide, long, color, power) {
		lamps.loose([x, y, wide, long], [0, 0, 0, 0], color, power);
	}

	/** An owl waves with its whole body; fed, it jumps for joy with the box before it. */
	/** An owl and its wings. wings(side) tells how each beats: raise: over its head, spread: how far the feathers are fanned, sweep: ahead of it, one number a feather each. */
	function layOwl(turn, at, size, light, wings, among = things, color = DOOR, second = [0, 0, 0]) {
		among.owl.place(turn, at, size, color, light, second);
		for (const side of [-1, 1]) {
			const { raise, spread, sweep } = wings(side);
			const root = plus(at, turned(turn, [side * 0.245, -0.02, 0.36]), size);
			for (const i of [0, 1, 2]) {
				const angle = 0.97 - raise[i] + (i - 1) * 0.34 * spread[i];
				const way = turnTimes(turnAbout(X, 0.12 + sweep[i]), turnAbout(Y, side * angle));
				among['feather' + i].place(turnTimes(turn, way), root, size, color, light, second);
			}
		}
	}

	/** Stars hang still and turn one after the other, so that a wave runs along their trail. What a magnet has hold of leaps to him. */
	function layStar(thing, x, y, time, run) {
		const pull = run.magnet > 0 ? Math.max(0, Math.min(1, 1.1 - y / 14)) ** 2 : 0;
		const shown = ease((58 - y) / 14);
		if (shown === 0) return;
		const turn = turnTimes(turnAbout(Z, Math.sin(time * 2.6 - thing.at * 0.16) * 0.9), turnAbout(X, -0.12));
		things.skyStar.place(turn, [x + (run.x - x) * pull, y, thing.y + (run.y + 1 - thing.y) * pull], 0.78 * shown, SNACK, 1.25);
	}

	function layPower({ power, sky, at, y: high }, x, y, time) {
		const name = { magnet: 'powerMagnet', shield: 'powerShield', double: 'powerDouble' }[power];
		const shown = ease((95 - y) / 20);
		const turn = turnTimes(turnAbout(Z, Math.sin(time * 1.9 + at) * 0.75), turnAbout(X, 0.05 * Math.sin(time * 2.7)));
		things[name].place(turn, [x, y, high + 0.25 + 0.09 * Math.sin(time * 3 + at)], 1.3 * shown, POWER_COLORS[power], 1);
		if (!sky) glowOnRoad(x, y, 1.7, 2.3, POWER_COLORS[power], 1.5 * shown);
	}

	function layWindow({ side, at, fed, number }, y, time, run) {
		const stall = STALLS[number % STALLS.length];
		const turn = facing(side);
		const place = (from) => plus([side * KERB, y, 0], turned(turn, from));
		const since = fed === undefined ? 0 : run.time - fed;
		const joy = fed === undefined ? 0 : Math.max(0, 1 - since / 0.9);
		// Its light steps back while he aims, for the frame to stand out.
		const aimed = fed === undefined && run.boxes > 0 && run.turbo <= 0 ? ease((1.3 + AIM - y / run.speed) / 0.5) : 0;
		// Once fed and close to the camera it is only in the way of what comes next: its light goes down.
		const near = fed === undefined ? 1 : 0.42 + 0.58 * ease((y - 1.5) / 3.5);
		const light = ((1 + 0.12 * Math.sin(time * 7)) * (1 - 0.45 * aimed) + joy * 0.35) * near;
		const catchUp = fed === undefined ? 0 : ease(since / 0.08);
		// The room behind her dims as she gets her box: it is her face that should be seen.
		things[stall].place(turn, [side * KERB, y, 0], 1, DOOR, light * (1 - 0.5 * catchUp));
		const { at: stood, move } = SIGNS[stall];
		const { lean = 0, spin = 0, lift = 0, size = 1 } = move(time + at, joy, fed === undefined ? 9 : since);
		const posed = turnTimes(turnAbout([0, 0, 1], spin), turnAbout(Y, lean));
		const now = aimed > 0 && Math.abs(y / run.speed - AIM) < 0.075;
		things[stall + 'Sign'].place(turnTimes(turn, posed), place(plus(stood, [0, 0, lift])), size * (now ? 1.08 : 1), DOOR, now ? 2.2 : light);
		const wave = Math.sin(time * 9 + at) * (0.10 - 0.055 * catchUp);
		const hop = Math.abs(Math.sin(time * 4.5 + at)) * 0.05 * (1 - catchUp) + Math.abs(Math.sin(since * 11)) * 0.16 * joy * catchUp;
		// Rock about the wings to keep both tips inside the frame.
		const tilt = turnAbout(Y, wave);
		const scale = stall === 'nest' ? 0.82 : 0.86;
		const perch = plus([0, 0.15, 1.11 + hop + (stall === 'nest' ? 0.044 : 0.018)], turned(tilt, [0, 0, 0.5]), -scale);
		perch[2] += scale * 0.5;
		// "Here!": waves one wing at a time inside the narrow window; once fed, claps both wings slightly forward in joy.
		const tight = stall === 'nest' || stall === 'arcade' ? 0.84 : 0.92;
		const flutter = (wing) => {
			const waveGate = Math.max(0, Math.sin(time * 4.5 + at + (wing > 0 ? 0 : Math.PI)));
			const waveBeat = (i) => 0.5 + 0.5 * Math.sin(time * 15 - i * 0.45);
			const clapBeat = (i) => 0.5 + 0.5 * Math.sin(since * 24 - i * 0.55);
			const raise = [0, 1, 2].map((i) => (1 - catchUp) * 0.32 * waveGate * waveBeat(i) + catchUp * (0.12 + 0.28 * joy) * clapBeat(i));
			// Slightly tuck feather spread on narrow frames (nest, arcade) and sweep forward when clapping so tips never clip walls or hats.
			const spread = [0, 1, 2].map((i) => tight * (0.86 + 0.14 * Math.sin((catchUp > 0.5 ? since * 24 : time * 15) - i * 0.45)));
			const sweep = [0, 1, 2].map((i) => (1 - catchUp) * 0.12 * waveGate + catchUp * (0.14 + 0.16 * joy * clapBeat(i)));
			return { raise, spread, sweep };
		};
		layOwl(turnTimes(turn, tilt), place(perch), scale, light, flutter);
		things[stall + 'Hat'].place(turnTimes(turn, tilt), place(perch), scale, DOOR, light);
		if (fed !== undefined) things.box.place(turn, counter(side, y), 0.72, SNACK, 1);
		glowOnRoad(side * 3.2, y - 0.8, 2.6, 4.2, DOOR, 1.5 * light);
	}

	/** What the town dreams of, turning slowly over one pavement and then the other, clear of the road. */
	function layHolos(first, last, distance, time, look, gates) {
		for (let plot = first; plot <= last; plot++) {
			// Between the strings of lanterns, and not in a gate.
			if ((plot + 4) % 8 || gates.some((gate) => Math.abs(gate.at - plot * PLOT - 7.4) < 5)) continue;
			const nth = Math.floor((plot + 4) / 8) & 3; // the title rides backwards, to plots below zero
			const side = nth % 2 ? 1 : -1;
			const at = [side * 3.0, plot * PLOT + 7.4 - distance, 6.1 + 0.14 * Math.sin(time * 0.9 + plot)];
			const [a, b] = [look.trims[nth % 4], look.signs[(nth + 1) % 4]];
			glowOnRoad(side * 3.4, at[1], 3, 4.5, a, 0.8);
			const sway = turnAbout(Z, -side * 0.25 + 0.45 * Math.sin(time * 0.5 + plot));
			const kind = nth % 4;
			if (kind === 2) {
				const { wings, lift, nod } = hover(time * 0.3);
				layOwl(turnTimes(sway, turnAbout(X, nod)), plus(at, [0, 0, 5 * lift - 1.2]), 2.5, 1, wings, holos, a, b);
			} else holos[['holoPup', 'holoBowl', '', 'holoCup'][kind]].place(kind ? turnAbout(Z, time * 0.55) : sway, at, 1.25, a, 1, b);
		}
	}

	/** Rigid-body physics world for smashed obstacles and split debris (cannon-es). */
	const rigid = createRigidWorld(boxes, spans);

	function layRigidBodies(run) {
		for (const entry of rigid.bodies) {
			const { body, pieces, age } = entry;
			const pos = [body.position.x, body.position.y - run.distance, body.position.z];
			if (pos[1] < -7 || pos[1] > FAR) continue;
			const q = [body.quaternion.x, body.quaternion.y, body.quaternion.z, body.quaternion.w];
			const heat = Math.max(0.55, 1.05 - age * 0.22);
			for (const piece of pieces) {
				const [turn, at] = [turnTimes(q, piece.stood), plus(pos, turned(q, piece.off))];
				if (entry.kind === 'lamp') things[piece.name].place(turn, at, 1, shown.signs[0], Math.sin(age * 46) + Math.sin(age * 31) > 0.4 ? 0.9 : 0.15, shown.trims[0]);
				else things[piece.name].place(turn, at, piece.size, DANGER, heat);
			}
		}
	}

	return {
		shops, pools, things, towers, lamps, holos, glowOnRoad,

		stepHits(hits, run, dt, splashes, onImpact) {
			rigid.step(hits, run, dt, splashes, onImpact);
		},

		clearHits() {
			rigid.clear();
		},

		/** What was broken along the street, as THING_VERTEX wants it. */
		wrecks(distance) {
			rigid.dents.slice(0, 12).forEach(({ x, from, to, top = 0 }, i) => dented.set([x, from - distance, to - distance, top], i * 4));
			return { uDent: dented, uDented: Math.min(12, rigid.dents.length) };
		},

		rigidCount() {
			return rigid.bodies.length;
		},

		rigidBodies() {
			return rigid.bodies;
		},

		lay({ look, distance, time, gates }) {
			for (const list of [...shops, ...pools, ...Object.values(things), ...Object.values(holos), towers, lamps]) list.clear();
			shown = look;
			const first = Math.floor((distance - 9) / PLOT);
			const last = Math.floor((distance + FAR) / PLOT);
			for (let plot = first; plot <= last; plot++) {
				const y = plot * PLOT - distance;
				for (const side of [-1, 1]) {
					const kind = shopAt(plot, side);
					const pick = hash(plot * 2 + (side > 0 ? 1 : 0), 77);
					const a = look.signs[Math.floor(pick * 4)];
					const b = look.trims[Math.floor((pick * 16) % 4)];
					const loose = hash(plot, side + 5) < 0.11 && Math.sin(time * 5 + plot * 3) + Math.sin(time * 7.3) > 1.5 ? 0.3 : 1;
					const at = shops[kind].next();
					shops[kind].data.set(side > 0 ? [1, 0, 0, WALL, 0, 1, 0, y, 0, 0, 1, 0] : [-1, 0, 0, -WALL, 0, -1, 0, y + PLOT, 0, 0, 1, 0], at);
					shops[kind].tint(at, a, loose, b);
					const pool = pools[kind].next();
					pools[kind].data.set([side * 1.2, y + PLOT / 2, side * 5, side * 15], pool);
					pools[kind].tint(pool, a, loose, b);
				}
				if (plot % 6 === 0 && !gates.some((gate) => Math.abs(gate.at - plot * PLOT - 5) < 7)) {
					const sway = Math.sin(time * 1.1 + plot) * 0.03;
					things.lanterns.place(turnAbout([1, 0, 0], sway), [0, y + 5, 0], 1, look.signs[Math.abs(plot / 6) % 4], 1, look.trims[Math.abs(plot / 6) % 4]);
				}
			}
			layHolos(first, last, distance, time, look, gates);
			for (const { at, name, color, trim } of gates) {
				const y = at - distance;
				if (y < -9 || y > FAR) continue;
				for (const kind of ['gate', `name${name}`]) things[kind].place(STILL, [0, y, 0], 1, color, 1, trim);
				glowOnRoad(0, y - 1.5, 6, 4, color, 0.7);
			}
			const block = 15;
			for (let i = Math.floor((distance - 5) / block); i <= Math.floor((distance + 210) / block); i++) {
				for (const side of [-1, 1]) {
					for (let row = 0; row < 2; row++) {
						const r = (n) => hash(i * 4 + (side + 1) + row, 100 + n);
						const wide = 8 + r(1) * 7;
						const tall = row ? 26 + r(2) ** 2 * 48 : 15 + r(2) ** 2 * 24;
						const x = side * (row ? 32 + r(3) * 22 : 13.5 + r(3) * 5);
						const y = i * block + r(4) * 5 - distance;
						const deep = 8 + r(5) * 5, seed = r(6);
						const light = r(7) < 0.5 ? look.signs[i & 3] : look.trims[i & 3];
						// Each footprint shares a facade and a light with its upper floors.
						const box = (inset, back, z, width, depth, height, kind) => {
							const left = side > 0 ? x + inset : x - inset - width;
							towers.loose([left, y + back, z, kind], [width, depth, height, seed], light, 1);
						};
						// One rooftop screen per eight blocks, alternating sides.
						const sign = (i & 15) === (side > 0 ? 1 : 9) && !row;
						const tiers = !sign && seed > 0.48;
						const split = tiers ? tall - Math.min(10.5, 0.31 * tall) : tall;
						box(0, 0, 0, wide, deep, split, 0);
						if (tiers) {
							const setback = 1.15 + 0.85 * seed;
							box(setback, 1.1, split, wide - 2.0 * setback, deep - 2.2, tall - split, 0);
						}
						if (sign) {
							// Hang the billboard above the shops on two steel outriggers.
							const arm = Math.abs(x) - 5.4;
							box(-arm, 1.6, 10.9, arm + 0.2, 0.45, 0.24, 1);
							box(-arm, 1.6, 14.4, arm + 0.2, 0.45, 0.24, 1);
							box(-arm, 1.1, 10.3, 4.8, 0.5, 7.9, 4);
						}
						const roof = 2.0 + (wide - 6.9) * (seed * 7 % 1);
						box(roof, 2, tall, 2.8, 3.5, 1.4 + seed, 1);
						if (seed > 0.73) box(roof + 1.1, 3.2, tall + 1.4 + seed, 0.16, 0.16, 2.5 + 4 * seed, 2);
						else if (seed > 0.57) {
							box(roof + 1.3, 3.65, tall + 1.4 + seed, 0.2, 0.2, 1.25, 1);
							box(roof + (side > 0 ? 1.4 : -2.2), 3.75, tall + 2.65 + seed, 3.6, 0.28, 0.54, 5);
						} else if (seed < 0.32) box(roof + 0.3, 2.5, tall + 1.4 + seed, 2.2, 2.4, 2.3, 3);
					}
				}
			}
			things.airship.place(STILL, [75 - ((time * 1.1) % 150), 118, 44 + Math.sin(time * 0.4)], 1.5, look.signs[0], 1, look.trims[0]);
		},

		/** sprint: how far the light of the final sprint has come up, 0 to 1. */
		layRun(run, time, hits, hand, sprint) {
			const sprintPop = 1 + 0.35 * sprint;
			for (const flight of run.flights) {
				const share = Math.min(1, flight.age / THROW_SECONDS);
				// It arrives as it will stand there: upright, as large and as bright.
				const settled = ease((share - 0.6) / 0.4);
				const size = 0.42 + 0.73 * ease(flight.age / 0.095) - 0.43 * settled;
				const roll = turnAbout([0.94, flight.side * 0.34, 0], (1 - share) * Math.PI * 2);
				things.box.place(turnTimes(roll, facing(flight.side)), flightAt(flight, run, hand(flight.side)), size, SNACK, 2.2 - 1.2 * settled);
			}
			for (const thing of run.things) {
				const y = thing.at - run.distance;
				let x = thing.lane * LANE_WIDTH;
				if (thing.kind === 'box') {
					if (thing.taken) continue;
					if (thing.sky) {
						layStar(thing, x, y, time, run);
						continue;
					}
					let bob = Math.sin(time * 3.4 + thing.at) * 0.08;
					if (run.turbo > 0 || (run.magnet > 0 && !thing.rush && !run.aloft)) {
						const pull = Math.max(0, Math.min(1, 1.1 - y / 14)) ** 2;
						x += (run.x - x) * pull;
						bob += (run.y + 1 - thing.y) * pull;
					}
					const turn = turnTimes(turnAbout([0, 0, 1], time * 2.4 + thing.at), turnAbout([1, 0, 0], 0.16));
					if (thing.rush) {
						things.box.place(turn, [x, y, thing.y - 0.45 + bob], 1.95, RUSH, 1.5, RUSH, -1);
						glowOnRoad(x, y, 1.9, 2.6, RUSH, 2.2);
						continue;
					}
					things.box.place(turn, [x, y, thing.y - 0.36 + bob], 1.5, SNACK, 1 + 0.25 * sprint);
					if (thing.y < 2) glowOnRoad(x, y, 1.3, 1.7, SNACK, 1.0 * sprintPop);
					continue;
				}
				if (thing.kind === 'power') {
					if (!thing.taken) layPower(thing, x, y, time);
					continue;
				}
				if (thing.kind === 'window') {
					layWindow(thing, y, time, run);
					continue;
				}
				if (thing.kind === 'ramp') {
					things.ramp.place(STILL, [x, y, 0], 1, BOARD, 1, [0.5, 0.9, 1]);
					glowOnRoad(x, y - 1.6, 2.2, 3.4, BOARD, 1.6);
					continue;
				}
				const hit = hits.get(thing);
				if (hit !== undefined && !thing.wide) {
					continue;
				}
				const beat = hit ? 0.12 : 1.15 + 0.45 * Math.max(0, Math.sin(time * 8 + thing.at));
				const pieces = piecesOf(thing, y, time, thing.pace, run.x);
				for (const [name, turn, at, size] of pieces) things[name].place(turn, at, size, DANGER, beat);
				const [, , [middle, near]] = pieces[0];
				// Where a tower will fall is lit before it does.
				const [glow, half] = thing.wide ? [0, 5.5] : thing.span === undefined ? [middle, 2] : [((thing.lane + thing.span) / 2) * LANE_WIDTH, 3.2];
				glowOnRoad(glow, (thing.span === undefined ? near : y) - (thing.way ? 0.3 : 1), half, thing.way ? 2.4 : 3.2, DANGER, 1.15 * beat * sprintPop);
			}
			layRigidBodies(run);
		},

		/** After the best runs he stands on its head: top dog. It rolls its eyes up at him, its mouth full of snacks. rise: 0 to 1. */
		layThrone(time, rise) {
			const { size, high } = THRONE, sulk = Math.sin(time * 1.3) * 0.02;
			const turn = turnTimes(turnAbout(Z, -0.12), turnAbout([0, 1, 0], sulk));
			const at = [0, -0.5, high * (rise - 1)];
			things.chaser.place(turn, at, size, DANGER, 0.55);
			for (const [name, own, from, share = 1] of [['chaserJaw', STILL, [0, 0, 0.5 + Math.abs(sulk) * 2]], ...HABITS.truck(time, 0, 9, 1, -9).slice(1)]) {
				const look = name === 'bullPupil' ? [0, 0, 0.13] : [0, 0, 0];
				things[name].place(turnTimes(turn, own), plus(at, turned(turn, plus(from, look)), size), size * share, DANGER, 0.7);
			}
			for (const [x, z, yaw] of [[-0.45, 0.9, 0.5], [0.1, 1.0, -0.3], [0.6, 0.9, 0.7]]) things.box.place(turnTimes(turnAbout(Z, yaw), turnAbout([0, 1, 0], yaw * 0.6)), plus(at, turned(turn, [x, -0.1, z]), size), 0.95 * size, SNACK, 1.2);
		},

		/** It leans in and snaps at the snack. gone: 0 to 1, as it is left behind when a run starts. */
		layLurker(time, gone, calm, wide) {
			if (calm) time = 1;
			const { at: [x, y, z], size, yaw } = wide ? LURKER.wide : LURKER.tall;
			const far = y + 130 * gone * gone, turn = turnTimes(turnAbout(Z, yaw), turnTimes(turnAbout([0, 1, 0], -0.05), turnAbout([1, 0, 0], 0.13 + 0.02 * Math.sin(time * 2.1))));
			things.chaser.place(turn, [x, far, z], size, DANGER, 1);
			for (const [name, own, from, share = 1] of [['chaserJaw', STILL, [0, 0, 0.06 + 0.08 * Math.sin(time * 2.1)]], ...HABITS.truck(time, 0, 9, 1, -9).slice(1)]) {
				const look = name === 'bullPupil' ? [-0.07, -0.1, -0.07] : [0, 0, 0];
				things[name].place(turnTimes(turn, own), plus([x, far, z], turned(turn, plus(from, look)), size), size * share, DANGER, 1);
			}
			if (gone < 0.18) glowOnRoad(x, far - 0.4, 2.2, 2.6, DANGER, 0.8 * (1 - gone / 0.18));
		},

		/**
		 * The owls Wonton fed escort him behind his shoulders wearing their own stall hats, hoist his backpack on taut
		 * harness cords during an Owl Lift, and scatter cleanly away on release, dive, or crash.
		 */
		layCrew({ crew, at, aloft, diving, lift = 0, time, dt = 1 / 60, run, bag, crown, sprites }) {
			// Reset crew visuals cleanly whenever a fresh delivery run begins.
			if (run && (run !== flock.run || run.time < flock.time - 0.1)) {
				flock.run = run;
				flock.carrying = false;
				flock.roster.length = 0;
				flock.fleeing.length = 0;
				flock.seen.clear();
			}
			flock.time = run ? run.time : time;
			const step = Math.min(0.05, Math.max(0, dt));
			const carrying = Boolean(aloft && !diving && lift > 0);
			// Taking off: up they go on slack cords (rise), the cords go taut and jerk them back (haul), and they climb with all they have (work).
			const since = LIFT_SECONDS - lift;
			const rise = carrying ? ease(since / GRAB_SECONDS) : 0;
			const haul = carrying && since > GRAB_SECONDS ? Math.exp(-(since - GRAB_SECONDS) * 5.5) : 0;
			const work = carrying ? 1 - ease((since - 0.45) / 0.6) : 0;
			const scatter = (owl, idx, reason) => {
				const side = owl.pos[0] >= at[0] ? 1 : -1;
				const spread = 0.65 + 0.55 * hash(idx, Math.floor(time * 10));
				const vx = side * (reason === 'dive' ? 4.8 : reason === 'scare' ? 4.2 : 3.4) * spread;
				const vy = reason === 'dive' ? 3.2 : reason === 'scare' ? -1.4 : 4.6;
				const vz = (reason === 'scare' ? 3.6 : 2.9) + 0.8 * (idx & 1);
				// After a dive they stay a moment, over the kerbs and clear of the lanes, to cheer the strike.
				const cheer = reason === 'dive' ? [(idx % 2 ? 1 : -1) * (2.9 + 0.3 * (idx >> 1)), 1.7 + 0.8 * (idx >> 1), 1.5 + 0.8 * (idx >> 1)] : null;
				flock.fleeing.push({ stall: owl.stall, pos: [...owl.pos], vel: [vx, vy, vz], cheer, age: 0, life: reason === 'scare' ? 0.92 : cheer ? 1.4 : 1.05, phase: owl.phase });
			};

			// Detect newly fed delivery windows so each recruit swoops directly out of its own stall with its stall hat.
			const newlyFed = run ? run.things.filter((thing) => thing.kind === 'window' && thing.fed !== undefined && !flock.seen.has(thing.number)) : [];
			newlyFed.sort((a, b) => a.fed - b.fed);
			for (const win of newlyFed) flock.seen.add(win.number);

			if (!carrying && flock.carrying) {
				// Release (letGo) or dive: all carrying owls let go of the straps and bank upward and outward cleanly.
				const reason = diving ? 'dive' : 'letGo';
				flock.roster.forEach((owl, idx) => scatter(owl, idx, reason));
				flock.roster.length = 0;
			}
			flock.carrying = carrying;
			flock.beat += step * (carrying ? 1.55 + 1.2 * work : 1.18);

			const targetCount = carrying ? CREW : crew;
			if (!carrying && flock.roster.length > targetCount) {
				// Crash halved the crew: frighten the lost owls away in a quick burst.
				const dropped = flock.roster.splice(targetCount);
				dropped.forEach((owl, idx) => scatter(owl, idx, 'scare'));
			}
			while (flock.roster.length < targetCount) {
				const idx = flock.roster.length;
				const win = newlyFed.shift();
				const stall = win ? STALLS[win.number % STALLS.length] : STALLS[(idx * 2 + (run?.fed ?? 0)) % STALLS.length];
				const from = win
					? [win.side * KERB, win.at - run.distance, 1.55]
					: [at[0] + (idx % 2 ? 1 : -1) * 1.6, at[1] - 0.5, at[2] + 2.4];
				flock.roster.push({ stall, from, pos: [...from], join: win ? 0 : 1, phase: idx * 0.27 + 0.13 * (idx >> 1) });
			}

			// Compute formation slots: compact shoulder escort on ground (never blocking lanes or curb windows),
			// or a staggered 2x2 harness rig anchored cleanly above the backpack during Owl Lift.
			const crownZ = crown ? crown[2] + 0.42 : at[2] + 1.95;
			const packTop = bag ? bag.center : [at[0], at[1] - 0.35, at[2] + 0.9];
			// None behind him: what is there dissolves, so that no hazard he has passed hides him.
			// They fly like geese, a V wide enough to leave the sky before him free.
			const liftRig = [
				[-1.05, 0.50, 1.28],
				[1.05, 0.50, 1.28],
				[-1.78, 0.05, 0.98],
				[1.78, 0.05, 0.98],
			];
			const escortRig = [
				[-0.78, 0.30, 1.56],
				[0.78, 0.30, 1.56],
				[-1.26, 0.25, 1.80],
				[1.26, 0.25, 1.80],
			];
			const phases = [0, 0.48, 0.24, 0.72];

			flock.roster.forEach((owl, i) => {
				const side = i % 2 ? 1 : -1;
				const beat = flock.beat + phases[i & 3];
				const { wings, lift: bob, nod } = hover(beat);
				let goal;
				if (carrying) {
					const [ox, oy, oz] = liftRig[i & 3];
					// Separate inner/outer X clamps so owls never stack when Wonton flies along a kerb lane.
					const limit = i < 2 ? 3.2 : 3.9;
					const spread = 0.62 + 0.38 * ease((since - 0.3) / 0.5);
					goal = [Math.max(-limit, Math.min(limit, packTop[0] + ox * spread)), packTop[1] + oy, packTop[2] + 0.45 + (oz - 0.45) * rise - 0.22 * haul + bob * (0.9 + 0.8 * work)];
				} else {
					const [ox, oy, oz] = escortRig[i & 3];
					// Softly tuck outer escort owls inward near road edges so curb delivery windows stay 100% clear.
					const x = Math.max(-3.05, Math.min(3.05, at[0] + ox));
					goal = [x, at[1] + oy, at[2] + oz + bob + 0.06 * Math.sin(time * 3.4 + i * 1.7)];
				}
				if (owl.join < 1) {
					owl.join = Math.min(1, owl.join + step / (carrying ? GRAB_SECONDS : 0.55));
					const k = ease(owl.join);
					const arc = Math.sin(k * Math.PI) * 0.65;
					owl.pos = [
						owl.from[0] + (goal[0] - owl.from[0]) * k,
						owl.from[1] + (goal[1] - owl.from[1]) * k,
						owl.from[2] + (goal[2] - owl.from[2]) * k + arc,
					];
				} else {
					const follow = Math.min(1, step * (carrying ? 27 : 9));
					owl.pos = [
						owl.pos[0] + (goal[0] - owl.pos[0]) * follow,
						owl.pos[1] + (goal[1] - owl.pos[1]) * follow,
						owl.pos[2] + (goal[2] - owl.pos[2]) * follow,
					];
				}

				const scale = carrying ? 0.52 : 0.44;
				const yaw = Math.PI + side * (carrying ? 0.14 : 0.10);
				const bank = side * (carrying ? 0.15 : 0.08 * Math.sin(time * 2.6 + i));
				const pitch = carrying ? -nod - 0.16 + 0.42 * work : -nod - 0.05;
				const turn = turnTimes(turnAbout(Z, yaw), turnTimes(turnAbout(Y, bank), turnAbout(X, pitch)));
				layOwl(turn, owl.pos, scale, carrying ? 1.2 : 1.12, wings);
				things[owl.stall + 'Hat'].place(turn, owl.pos, scale, DOOR, carrying ? 1.2 : 1.12);

				// The cord from her talons to his bag: it hangs in a bow until she has flown it out, and hums for a moment as it goes taut.
				if (carrying && bag && sprites) {
					const raw = bag.strap(i);
					const anchor = [raw[0] + side * 0.05, raw[1] - 0.02, raw[2] - 0.03];
					const talon = [owl.pos[0], owl.pos[1], owl.pos[2] + 0.03];
					const slack = 0.42 * (1 - rise), hum = 0.05 * haul * Math.sin(since * 70 + i);
					const point = (t) => anchor.map((v, k) => v + (talon[k] - v) * t + 4 * t * (1 - t) * (k === 2 ? -slack : k === 0 ? side * slack * 0.6 + hum : 0));
					for (let n = 0; n < 6; n++) {
						const [a, b] = [point(n / 6), point((n + 1) / 6)];
						sprites.loose([...a, 0.012], [b[0] - a[0], b[1] - a[1], b[2] - a[2], 3], [0.42, 1.0, 0.76], 0.9 + 2.6 * haul);
					}
					sprites.loose([...anchor, 0.05 + 0.06 * haul], [0, 0, 0, 0], [0.7, 1, 0.88], 2 + 4 * haul);
				}
			});

			// Animate scattering or released owls banking smoothly away until they clear the view.
			for (let i = flock.fleeing.length - 1; i >= 0; i--) {
				const owl = flock.fleeing[i];
				owl.age += step;
				if (owl.age >= owl.life) {
					flock.fleeing.splice(i, 1);
					continue;
				}
				// They face him while they cheer, and turn away as they leave.
				const leaving = owl.cheer ? ease((owl.age - 0.8) / 0.25) : 1;
				if (leaving === 0) {
					const hop = 0.12 * Math.abs(Math.sin(owl.age * 9 + owl.phase * 6));
					owl.pos = owl.pos.map((v, k) => v + (owl.cheer[k] + (k === 2 ? hop : 0) - v) * Math.min(1, step * 15));
				} else {
					owl.pos = owl.pos.map((v, k) => v + owl.vel[k] * leaving * step);
					owl.vel[2] += 1.8 * step;
				}
				const fade = 1 - ease((owl.age - owl.life * 0.65) / (owl.life * 0.35));
				const scale = (owl.cheer ? 0.62 : 0.48) * Math.max(0.15, fade);
				const side = owl.vel[0] >= 0 ? 1 : -1;
				const { wings, nod } = hover(time * 2.1 + owl.phase);
				const sway = 0.16 * Math.sin(owl.age * 11 + owl.phase * 6);
				const yaw = -side * 0.48 + leaving * side * (Math.PI + 0.03);
				const turn = turnTimes(turnAbout(Z, yaw), turnTimes(turnAbout(Y, sway + (side * 0.32 - sway) * leaving), turnAbout(X, nod - (2 * nod + 0.18) * leaving)));
				layOwl(turn, owl.pos, scale, 1.1 * fade, wings);
				things[owl.stall + 'Hat'].place(turn, owl.pos, scale, DOOR, 1.1 * fade);
			}
		},

		/** Under the last gate his customers wait, the more the better he fed the street. They fly up as he comes through. y: how far the gate still is. */
		layWelcome(y, fed, time) {
			if (y < 0 || y > FAR) return;
			[[1, 2.75, 1.9], [6, -2.75, 1.8], [14, 0, 2.2]].forEach(([least, x, z], i) => {
				if (fed < least) return;
				const [stall] = CUSTOMERS[i];
				const { wings, lift, nod } = hover(time * 1.15 + i * 0.37);
				const turn = turnTimes(turnAbout(Z, -0.16 * Math.sign(x)), turnTimes(turnAbout(Y, 0.16 * Math.sin(time * 6 + i * 2)), turnAbout(X, nod)));
				const at = [x, y - 0.7, z + lift + 0.12 * Math.sin(time * 6 + i * 2) + 1.2 * ease(1 - y / 12)];
				layOwl(turn, at, 1.5, 1.15, wings);
				things[stall + 'Hat'].place(turn, at, 1.5, DOOR, 1.15);
			});
		},

		/** Who meets him at the end: his customers after a good run, one at his side and one on each paw, or two of those he ran into, laughing. since: seconds after it. */
		layGuests(time, perches, since, proud, wide) {
			if (proud) {
				CUSTOMERS.forEach(([stall, over, scale], i) => {
					const here = ease((since - 0.2 - i * 0.16) / 0.4);
					if (here === 0) return;
					const [x, y, z] = plus(over, perches[i]);
					const beat = time * 5.2 + i * 1.9;
					// Asymmetric fast-down / slower-up hover flap with compact spread so cheering guests stay close to him.
					const flap = (late) => { const t = beat * 2 - late; return t - 0.38 * Math.cos(t); };
					const feathers = [0, 0.32, 0.64];
					const turn = turnTimes(turnAbout(Z, -0.24 * Math.sign(x) * (i ? 1 : 0)), turnAbout(Y, 0.14 * Math.sin(beat)));
					const at = [x + Math.sign(x) * (1 - here) * 2, y, z + Math.abs(Math.sin(beat)) * 0.09 - 0.028 * Math.cos(flap(0.7))];
					const wings = () => ({
						raise: feathers.map((late) => 0.04 + 0.42 * Math.cos(flap(late))),
						spread: feathers.map((late) => 0.84 + 0.24 * Math.sin(flap(late))),
						sweep: feathers.map((late) => 0.08 + 0.22 * Math.sin(flap(late))),
					});
					layOwl(turn, at, scale, 1.25, wings);
					things[stall + 'Hat'].place(turn, at, scale, DOOR, 1.25);
					things.box.place(turn, plus(at, turned(turn, [0, -0.36 * scale, -0.06 * scale])), 0.62 * scale, SNACK, 1.2);
				});
				return;
			}
			const here = ease((since - 0.2) / 0.5);
			const [x, y] = wide ? [1.30, 2.7] : [0.84, 1.9];
			const shake = Math.abs(Math.sin(time * 9)) * 0.05;
			for (const [name, turn, at, size] of bodyOf({ kind: 'crab', lane: 0, at: 0 }, 0, time, 1)) things[name].place(turn, [x + (1 - here) * 3 + at[0] * 0.55, y + at[1] * 0.55, at[2] * 0.55 + shake], 0.55 * size, DANGER, 1.2);
			const nod = turnAbout(Y, 0.1 * Math.sin(time * 9));
			const over = [(wide ? 1.16 : 0.91) + (1 - here) * 3, wide ? 2.1 : 1.5, 0.95 + Math.sin(time * 3) * 0.06];
			things.drone.place(nod, over, 0.62, DANGER, 1.1);
			things.laugh.place(nod, plus(over, turned(nod, [0, -0.375, 2.26]), 0.62), 0.62, DANGER, 1.1);
			for (const s of [-1, 1]) things.impeller.place(turnTimes(nod, turnAbout(Z, s * time * 14)), plus(over, turned(nod, [s * 0.74, 0.03, 2.39]), 0.62), 0.62, DANGER, 1.1);
		},

		layBoxes(boxes) {
			for (const { at, turn, size, heat = 1 } of boxes) things.box.place(turn, at, size, SNACK, heat);
		},
	};
}
