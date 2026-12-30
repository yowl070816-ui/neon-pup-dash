// What stands along the street this frame: shops, towers, hazards, boxes and their light on the road.
import { AIM, LANE_WIDTH, PLOT, SHOP_KINDS, THROW_SECONDS, hash, shopAt } from './dodgeThrowSmash.js';
import { BOARD, DANGER, DOOR, RUSH, SNACK } from './palette.js';
import { plus, turnAbout, turnTimes, turned, writeRows } from './gl.js';

const WALL = 6.2;
const FAR = 128;
/** Where the owls wait: eight stalls, one after the other. Each owl has a hat to go with its own. */
export const STALLS = ['window', 'noodles', 'nest', 'tea', 'arcade', 'lantern', 'pagoda', 'letterbox'];
export const STANDING = [...STALLS, ...STALLS.map((stall) => stall + 'Hat'), ...STALLS.map((stall) => stall + 'Sign'), 'box', 'low', 'high', 'truck', 'owl', 'feather0', 'feather1', 'feather2', 'cart', 'scooter', 'drone', 'beam', 'boom', 'post', 'ramp', 'basket', 'bun', 'crab', 'jaw', 'claw', 'prong', 'roller', 'rollerFace', 'jumpSign', 'slideSign', 'tentacle', 'leftWing', 'rightWing', 'snakeHead', 'forkedTongue', 'glare', 'blink', 'laugh', 'roar'];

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

/** Where a thrown snack is, `late` seconds ago: out of his paw, in a bow through the window. hand: where that paw is. */
export function flightAt({ side, at, age, short }, run, hand, late = 0) {
	const t = Math.max(0, Math.min(1, (age - late - 0.06) / (THROW_SECONDS - 0.06)));
	const to = [side * (short ? 4.5 : KERB - 0.05), at - run.distance, short ? 0.35 : 1.45];
	return [0, 1, 2].map((i) => hand[i] + (to[i] - hand[i]) * t + (i === 2 ? 3.2 * t * (1 - t) : 0));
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
	if (kind === 'boom') return [turnAbout([0, 1, 0], 0.72 * ease((left - 0.8) / 0.73)), [HINGE[0], y, HINGE[2]]];
	return [STILL, [x, y, 0]];
}

/** Slow, fast, slow, from 0 to 1. */
function ease(t) {
	t = Math.max(0, Math.min(1, t));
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

/** Five steamers and a bun, piled high, fall over: the foot pivots first, then they part as they skid along the road. The bun rolls upright. */
function topple(x, y, left, phase, side) {
	const fall = ease((1.5 - left) / 0.56);
	const spread = ease((1.08 - left) / 0.29);
	const rock = Math.sin(phase) * (0.04 + 0.12 * ease((2.1 - left) / 0.5));
	const angle = side * (fall * HALF_PI + (1 - fall) * rock);
	const turn = turnAbout(Y, angle);
	const dx = Math.sin(angle), dz = Math.cos(angle);
	const parts = [];
	for (let i = 0; i < 6; i++) {
		// The bun stands half a metre to each side of its middle, and ends where the second lane does.
		const along = i < 5 ? i * (0.48 + spread * 0.145) : 2.78 + spread * (LANE_WIDTH + 1.8 - 0.5 - 2.78);
		const at = [x + dx * along - side * spread * 0.9, y, 0.5 * Math.abs(dx) + dz * along];
		parts.push(i < 5 ? ['basket', turn, at, 1] : ['bun', turnAbout(Y, side * (1 - fall) * rock), at, 1]);
	}
	return parts;
}

/** The crab peeps out, then crawls into its lane. */
function scuttle(x, y, left, phase, offset) {
	const peek = ease((2.05 - left) / 0.27);
	const move = ease((1.66 - left) / 0.86);
	const stride = Math.sin(phase) * move * (1 - move);
	const cx = x + (offset ? offset * (1 - move) * (1 - 0.14 * peek) : 0.1 * stride);
	const cy = y + stride * 0.24;
	const pieces = [['crab', STILL, [cx, cy, 0], 1]];
	for (const side of [-1, 1]) {
		const hinge = [cx + side * 0.755, cy - 0.17, 0.88 + 0.14 * peek * (1 - move)];
		const open = 0.025 + 0.15 * Math.max(0, Math.sin(phase + side * 0.8)) ** 2;
		for (const half of [-1, 1]) {
			const mirror = half < 0 ? turnAbout(Z, Math.PI) : STILL;
			// Open towards the centre, keeping the outside shell inside the lane.
			const tilt = half === side ? -0.03 * side : -side * (0.30 + open * 1.65);
			pieces.push(['jaw', turnTimes(turnAbout(Y, tilt), mirror), hinge, half === side ? 0.92 : 0.70]);
		}
	}
	return pieces;
}

/** The claw hangs, drops open, and closes. */
function descend(x, y, left, phase) {
	const drop = ease((1.7 - left) / 0.69);
	const close = ease((1.13 - left) / 0.34);
	const z = 2.23 + (1 - drop) * (2.6 + 0.12 * Math.sin(phase));
	const open = (0.2 + 0.39 * drop) * (1 - close);
	const pieces = [['claw', STILL, [x, y, z], 1]];
	for (const angle of [0, Math.PI, HALF_PI]) {
		const turn = turnTimes(turnAbout(Z, angle), turnAbout(Y, -open));
		pieces.push(['prong', turn, [x + 0.5 * Math.cos(angle), y + 0.5 * Math.sin(angle), z], 1]);
	}
	return pieces;
}

/** The way each link of an octopus arm points when it hangs and when it waves. 0: down, a quarter turn: out, a half turn: up. */
const HANGING = [-0.35, -0.2, 0.1, 0.6, 1.2, 1.8, 2.4, 3.0];
const RAISED = [0.7, 1.15, 2.15, 3.0, 3.4, 3.5, 3.45, 3.35];

/**
 * What moves on a hazard that stands still: [name, turn, place] each, from the hazard's own origin. For looks only, the rules do not know.
 * left: seconds until he is there.
 */
const HABITS = {
	/** Two arms, link by link. While one hangs over the counter, the other waves. */
	cart(time, at) {
		const parts = [];
		for (const side of [-1, 1]) {
			const up = ease(0.5 + 0.9 * Math.sin(time * 2.3 + at + side * HALF_PI));
			let x = side * 0.54, z = 1.16, size = 1;
			for (let i = 0; i < 8; i++) {
				const way = HANGING[i] + (RAISED[i] - HANGING[i]) * up + (0.07 + 0.05 * i) * Math.sin(time * 7 + at - i * 0.8);
				parts.push(['tentacle', turnAbout(Y, -side * way), [x, -0.13, z], size]);
				x += side * Math.sin(way) * 0.185 * size;
				z -= Math.cos(way) * 0.185 * size;
				size *= 0.83;
			}
		}
		return parts;
	},

	scooter(time, at) {
		const pulse = Math.sin(time * 4.8 + at);
		const flap = 0.05 + (0.31 + 0.058 * pulse) * Math.sin(time * 39 + at + 0.7 * pulse);
		return [['leftWing', turnAbout(Y, flap), [-0.12, 0.016, 0.77]], ['rightWing', turnAbout(Y, -flap), [0.12, 0.016, 0.77]]];
	},

	/** The snake weighs him up, its head from side to side, and tastes the air twice in a row. */
	high(time, at) {
		const turn = turnTimes(turnAbout(Z, 0.22 * Math.sin(time * 1.7 + at)), turnAbout(Y, 0.13 * Math.sin(time * 2.6 + at)));
		const head = [0.42, -0.33, 1.93];
		const beat = (time * 0.75 + at * 0.37) % 1;
		const out = beat < 0.5 ? Math.sin((beat % 0.25) * 4 * Math.PI) ** 0.6 : 0;
		const parts = [['snakeHead', turn, head]];
		if (out > 0.02) parts.push(['forkedTongue', turnTimes(turn, turnAbout(X, 0.25 * Math.sin(time * 38 + at))), plus(head, turned(turn, [0, -0.32, -0.13])), out]);
		return parts;
	},

	/** It glares, blinks, laughs at him, and roars in the last second. */
	drone(time, at, left) {
		const beat = (time * 0.42 + at * 0.29) % 1;
		const mood = left < 0.9 ? 'roar' : beat > 0.62 ? 'laugh' : beat % 0.31 > 0.26 ? 'blink' : 'glare';
		return [[mood, STILL, [0, -0.375, 2.26 + (mood === 'laugh' ? 0.02 * Math.sin(time * 24) : 0)]]];
	},
};

/** Who comes to thank him: the hat, the place on a wide screen and on an upright phone, the size. */
const CUSTOMERS = [
	['noodles', [1.13, 1.0, 1.30], [0.95, 0.7, 0.9], 0.60],
	['letterbox', [1.04, 0.8, 0.46], [-0.95, 0.7, 0.8], 0.62],
	['pagoda', [1.02, 1.5, 2.28], [1.05, 1.2, 0.1], 0.60],
];

/** Where a hazard wears its way out: [sign, size, places from its own origin]. It is seated again before he is there. */
const WAY_SIGNS = {
	low: ['jumpSign', 1, [[0, -0.44, 0.42]]],
	high: ['slideSign', 1.75, [[-0.36, 0.0, 2.10]]],
	drone: ['slideSign', 0.98, [[0, -0.34, 1.69]]],
	claw: ['slideSign', 1.05, [[0, -0.34, 1.14]]],
	boom: ['slideSign', 1.2, [[-6.52, -0.07, 0.60], [-4.22, -0.07, 0.60], [-1.92, -0.07, 0.60]]],
};
/** Far off, a sign is more than twice its size, so it reads as large as it will from near. */
const farness = (y) => ease((y - 12) / 26);

/** Every piece of a hazard and its sign. */
export function piecesOf(thing, y, time, speed) {
	const pieces = bodyOf(thing, y, time, speed);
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
function bodyOf(thing, y, time, speed) {
	const { kind, lane, at, from = lane } = thing;
	const x = lane * LANE_WIDTH;
	const left = y / Math.max(1, speed);
	// Adjacent actors share an arrival time but have independent gestures.
	const phase = at + lane * 2.17;
	if (kind === 'steamer') return topple(x, y, left, time * 9 + phase, Math.sign(thing.span - lane));
	if (kind === 'crab') return scuttle(x, y, left, time * 14 + phase, (from - lane) * LANE_WIDTH);
	if (kind === 'claw') return descend(x, y, left, time * 3 + phase);
	if (kind === 'roller') {
		// Only the extra travel relative to the pavement rolls the cylinder.
		const travel = Math.max(0, y) * 0.28;
		return [[kind, turnAbout(X, at - travel / 0.54), [x, y + travel, 0.56], 1], ['rollerFace', turnAbout(Y, 0.062 * Math.sin(time * 5.5 + phase) * ease((left - 0.8) / 0.5)), [x, y + travel, 0.56], 1]];
	}
	const [turn, pos] = stance(thing, x, y, time + lane * 0.31, left);
	const size = kind === 'scooter' ? 1.12 : 1;
	const pieces = [[kind, turn, pos, size]];
	for (const [name, own, from, share = 1] of HABITS[kind]?.(time, phase, left) ?? []) {
		pieces.push([name, turnTimes(turn, own), plus(pos, turned(turn, from), size), size * share]);
	}
	if (kind === 'boom') pieces.push(['post', STILL, [0, y, 0], 1]);
	return pieces;
}

export function createStreet() {
	const [shops, pools] = [0, 1].map(() => Array.from({ length: SHOP_KINDS }, () => new Instances(8)));
	const things = Object.fromEntries([...STANDING, 'lanterns', 'airship', 'gate', 'name0', 'name1', 'name2', 'name3', 'name4', 'name5'].map((kind) => [kind, new Instances(16)]));
	const towers = new Instances(64);
	const lamps = new Instances(48);

	function glowOnRoad(x, y, wide, long, color, power) {
		lamps.loose([x, y, wide, long], [0, 0, 0, 0], color, power);
	}

	/** An owl waves with its whole body; fed, it jumps for joy with the box before it. */
	/** An owl and its wings. wings(side) tells how each beats: raise: over its head, spread: how far the feathers are fanned, sweep: ahead of it, one number a feather each. */
	function layOwl(turn, at, size, light, wings) {
		things.owl.place(turn, at, size, DOOR, light);
		for (const side of [-1, 1]) {
			const { raise, spread, sweep } = wings(side);
			const root = plus(at, turned(turn, [side * 0.245, -0.02, 0.36]), size);
			for (const i of [0, 1, 2]) {
				const angle = 0.97 - raise[i] + (i - 1) * 0.34 * spread[i];
				const way = turnTimes(turnAbout(X, 0.12 + sweep[i]), turnAbout(Y, side * angle));
				things['feather' + i].place(turnTimes(turn, way), root, size, DOOR, light);
			}
		}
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
		things[stall].place(turn, [side * KERB, y, 0], 1, DOOR, light);
		const { at: stood, move } = SIGNS[stall];
		const { lean = 0, spin = 0, lift = 0, size = 1 } = move(time + at, joy, fed === undefined ? 9 : since);
		const posed = turnTimes(turnAbout([0, 0, 1], spin), turnAbout(Y, lean));
		const now = aimed > 0 && Math.abs(y / run.speed - AIM) < 0.075;
		things[stall + 'Sign'].place(turnTimes(turn, posed), place(plus(stood, [0, 0, lift])), size * (now ? 1.08 : 1), DOOR, now ? 2.2 : light);
		const catchUp = fed === undefined ? 0 : ease(since / 0.08);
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
		if (fed !== undefined) things.box.place(turn, place([0, -0.12, 1.11]), 0.72, SNACK, 1);
		glowOnRoad(side * 3.2, y - 0.8, 2.6, 4.2, DOOR, 1.5 * light);
	}

	/** Smashed in a turbo: it tumbles off, and what is made of pieces bursts into them. */
	function fling(thing, hit, t) {
		const pieces = piecesOf(thing, hit.ahead, hit.time, thing.pace);
		const heavy = ['truck', 'cart'].includes(thing.kind);
		const whole = !!HABITS[thing.kind] || thing.kind === 'low';
		const [, , middleOf] = pieces[0];
		const middle = heavy ? 3 : 0.7;
		pieces.forEach(([name, stood, at, size], i) => {
			const wild = whole || pieces.length === 1 ? 0 : hash(i, 91) - 0.5;
			const tumble = turnTimes(turnAbout([1, 0, 0], -t * (heavy ? 1.3 : 6 + wild * 5)), turnAbout([0, 1, 0], hit.side * t * (heavy ? 1.6 : 5 - wild * 6)));
			// What belongs to one body turns with it.
			const about = plus(turned(tumble, [0, middle, middle * 0.5]), turned(tumble, plus(at, middleOf, -1)), whole ? -1 : 0);
			if (whole) at = middleOf;
			things[name].place(turnTimes(tumble, stood), [
				at[0] + hit.side * t * (heavy ? 12 : 8) + wild * 14 * t - about[0],
				at[1] + t * (heavy ? 20 : 13) * (1 + wild * 0.6) + middle - about[1],
				// What hung in the air drops; the rest is thrown up.
				Math.max(0, at[2] + t * (at[2] > 2 ? 3 : heavy ? 13 : 10) * (1 + Math.abs(wild) * 0.6) - 9 * t * t) + middle * 0.5 - about[2] + 0.2,
			], size, DANGER, 1);
		});
	}

	return {
		shops, pools, things, towers, lamps, glowOnRoad,

		lay({ look, distance, time, sprint, gates }) {
			for (const list of [...shops, ...pools, ...Object.values(things), towers, lamps]) list.clear();
			const first = Math.floor((distance - 9) / PLOT);
			const last = Math.floor((distance + FAR) / PLOT);
			for (let plot = first; plot <= last; plot++) {
				const y = plot * PLOT - distance;
				for (const side of [-1, 1]) {
					const kind = shopAt(plot, side);
					const pick = hash(plot * 2 + (side > 0 ? 1 : 0), 77);
					const a = look.signs[Math.floor(pick * 4)];
					const b = look.trims[Math.floor((pick * 16) % 4)];
					const loose = hash(plot, side + 5) < 0.11 && Math.sin(time * 31 + plot * 3) + Math.sin(time * 47) > 1.1 ? 0.25 : 1;
					const at = shops[kind].next();
					shops[kind].data.set(side > 0 ? [1, 0, 0, WALL, 0, 1, 0, y, 0, 0, 1, 0] : [-1, 0, 0, -WALL, 0, -1, 0, y + PLOT, 0, 0, 1, 0], at);
					shops[kind].tint(at, a, loose, b);
					const pool = pools[kind].next();
					pools[kind].data.set([side * 1.2, y + PLOT / 2, side * 5, side * 15], pool);
					pools[kind].tint(pool, a, loose, b);
				}
				if (plot % 4 === 0 && !gates.some((gate) => Math.abs(gate.at - plot * PLOT - 5) < 7)) {
					const sway = Math.sin(time * 1.1 + plot) * 0.03;
					things.lanterns.place(turnAbout([1, 0, 0], sway), [0, y + 5, 0], 1, look.signs[Math.abs(plot >> 2) % 4], 1, look.trims[Math.abs(plot >> 2) % 4]);
				}
			}
			for (const { at, name, color, trim } of gates) {
				const y = at - distance;
				if (y < -9 || y > FAR) continue;
				for (const kind of ['gate', `name${name}`]) things[kind].place(STILL, [0, y, 0], 1, color, 1, trim);
				glowOnRoad(0, y - 1.5, 6, 4, color, 0.7);
			}
			const block = 15;
			for (let i = Math.floor((distance - 5) / block); i <= Math.floor((distance + 210) / block); i++) {
				for (const side of [-1, 1]) {
					for (const row of [0, 1]) {
						const r = (n) => hash(i * 4 + (side + 1) + row, 100 + n);
						const wide = 8 + r(1) * 7;
						const tall = row ? 26 + r(2) ** 2 * 48 : 15 + r(2) ** 2 * 24;
						const x = side * (row ? 32 + r(3) * 22 : 13.5 + r(3) * 5);
						towers.loose([side > 0 ? x : x - wide, i * block + r(4) * 5 - distance, 0, 0], [wide, 8 + r(5) * 5, tall, r(6)], r(7) < 0.5 ? look.signs[i & 3] : look.trims[i & 3], 1);
					}
				}
			}
			things.airship.place(STILL, [75 - ((time * 1.1) % 150), 118, 44 + Math.sin(time * 0.4)], 1.5, look.signs[0], 1, look.trims[0]);
			if (sprint) glowOnRoad(0, 40, 5, 60, SNACK, 0.22);
		},

		layRun(run, time, hits, hand) {
			for (const flight of run.flights) {
				const share = Math.min(1, flight.age / THROW_SECONDS);
				things.box.place(turnAbout([0.94, flight.side * 0.34, 0], -share * 7), flightAt(flight, run, hand(flight.side)), 0.95 + share * 0.35, SNACK, 2.2);
			}
			for (const thing of run.things) {
				const y = thing.at - run.distance;
				let x = thing.lane * LANE_WIDTH;
				if (thing.kind === 'box') {
					if (thing.taken) continue;
					let bob = Math.sin(time * 3.4 + thing.at) * 0.08;
					if (run.turbo > 0) {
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
					things.box.place(turn, [x, y, thing.y - 0.36 + bob], 1.5, SNACK, 1);
					if (thing.y < 2) glowOnRoad(x, y, 1.3, 1.7, SNACK, 1.0);
					continue;
				}
				if (thing.kind === 'window') {
					layWindow(thing, y, time, run);
					continue;
				}
				if (thing.kind === 'ramp') {
					things.ramp.place(STILL, [x, y, 0], 1, BOARD, 0.8 + 0.3 * Math.sin(time * 9 - y * 0.4), [0.5, 0.9, 1]);
					glowOnRoad(x, y - 1.6, 2.2, 3.4, BOARD, 1.6);
					continue;
				}
				const hit = hits.get(thing);
				if (hit !== undefined && !thing.wide) {
					if (time - hit.time < 1.1) fling(thing, hit, time - hit.time);
					continue;
				}
				const beat = hit ? 0.12 : 1.15 + 0.45 * Math.max(0, Math.sin(time * 8 + thing.at));
				const pieces = piecesOf(thing, y, time, thing.pace);
				for (const [name, turn, at, size] of pieces) things[name].place(turn, at, size, DANGER, beat);
				const [, , [middle, near]] = pieces[0];
				// Where a tower will fall is lit before it does.
				const [glow, half] = thing.wide ? [0, 5.5] : thing.span === undefined ? [middle, 2] : [((thing.lane + thing.span) / 2) * LANE_WIDTH, 3.2];
				glowOnRoad(glow, (thing.span === undefined ? near : y) - (thing.way ? 0.3 : 1), half, thing.way ? 2.4 : 3.2, DANGER, 1.15 * beat);
			}
		},

		/** The truck on the title: right behind him, snapping. gone: 0 to 1, as it is left behind when a run starts. */
		layChaser(time, gone, calm) {
			const jolt = calm ? 0 : 1;
			const lunge = Math.max(0, Math.sin(time * 2.1)) ** 3 * 0.55 * jolt;
			const y = 2.7 - lunge + 130 * gone * gone;
			const rock = turnTimes(turnAbout([0, 1, 0], Math.sin(time * 5.3) * 0.022 * jolt), turnAbout([1, 0, 0], (-0.05 + Math.sin(time * 7.9) * 0.014) * jolt));
			things.truck.place(rock, [0.36, y, 0.06 + Math.abs(Math.sin(time * 9)) * 0.05 * jolt], 1.52, DANGER, 0.62 + 0.10 * Math.sin(time * 8));
			glowOnRoad(0.34, y - 1.6, 2.8, 4.2, DANGER, 1.4 * (1 - gone));
			// The customer, in the air before them, wings wide for the box he throws.
			if (gone < 0.3) {
				const { wings, lift, nod } = hover(time * (calm ? 0.5 : 1));
				const turn = turnTimes(turnAbout(Z, -0.35), turnTimes(turnAbout(Y, -0.13 + Math.sin(time * 1.7) * 0.07), turnAbout(X, nod)));
				layOwl(turn, [0.72 + gone * 9 + Math.sin(time * 1.1) * 0.015, -0.1, 0.81 + Math.sin(time * 1.9) * 0.025 + lift], 0.55, 1.2, wings);
			}
		},

		/** Who meets him at the end: his customers after a good run, or two of those he ran into, laughing. since: seconds after it. */
		layGuests(time, since, proud, wide) {
			if (proud) {
				CUSTOMERS.forEach(([stall, onWide, onTall, scale], i) => {
					const here = ease((since - 0.2 - i * 0.16) / 0.4);
					if (here === 0) return;
					const [x, y, z] = wide ? onWide : onTall;
					const beat = time * 5.2 + i * 1.9;
					// Asymmetric fast-down / slower-up hover flap with compact spread so cheering guests stay clear of the pup.
					const flap = (late) => { const t = beat * 2 - late; return t - 0.38 * Math.cos(t); };
					const feathers = [0, 0.32, 0.64];
					const turn = turnTimes(turnAbout(Z, -0.24 * Math.sign(x)), turnAbout(Y, 0.14 * Math.sin(beat)));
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
			const [x, y] = wide ? [1.22, 1.9] : [0.96, 1.3];
			const shake = Math.abs(Math.sin(time * 9)) * 0.05;
			for (const [name, turn, at] of bodyOf({ kind: 'crab', lane: 0, at: 0 }, 0, time, 1)) things[name].place(turn, [x + (1 - here) * 3 + at[0] * 0.55, y + at[1] * 0.55, at[2] * 0.55 + shake], 0.55, DANGER, 1.2);
			const nod = turnAbout(Y, 0.1 * Math.sin(time * 9));
			const over = [x * 0.95 + (1 - here) * 3, y + 0.2, 0.95 + Math.sin(time * 3) * 0.06];
			things.drone.place(nod, over, 0.62, DANGER, 1.1);
			things.laugh.place(nod, plus(over, turned(nod, [0, -0.375, 2.26]), 0.62), 0.62, DANGER, 1.1);
		},

		layBoxes(boxes) {
			for (const { at, turn, size, heat = 1 } of boxes) things.box.place(turn, at, size, SNACK, heat);
		},
	};
}
