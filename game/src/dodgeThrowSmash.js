// One delivery run as plain data: no canvas, clock or DOM, so Node can play it too (tools/playtest.ts).
import { RUN_SECONDS, difficultyAt } from './risingDifficulty.js';

/** What each thing pays, before the combo multiplies it. */
const POINTS = { box: 10, rush: 200, owlFed: 150, close: 75, smash: 60 };
/** More for every box in a row that a full bag has no room for. */
const SPARE_BONUS = 15;
export const LANE_WIDTH = 2.3;
export const MAX_BOXES = 5;
export const MAX_COMBO = 8;
/** Three rush orders start a turbo: every hazard he smashes pays more than the last. */
export const TURBO_CHARGE = 3;
export const TURBO_SECONDS = 4.5;
/** A throw is perfect this many seconds before he passes the window. */
export const AIM = 0.36;
const PERFECT = 0.075;
/** Thrown sooner than this, a snack falls short; sooner still there is nobody to throw to, and he keeps it. */
const FAR = 0.62;
const NOBODY = 0.95;
const LATEST = 0.04;
export const THROW_SECONDS = 0.26;
/** What a player needs to see a sign and press a key. */
const REACT_SECONDS = 0.2;
/** The road is clear this long before the finish. */
const CLEAR_SECONDS = 0.4;
const UNSEEN = 60;

const VIEW_AHEAD = 150;
const LANE_SPEED = 17;
const JUMP_SECONDS = 0.6;
const JUMP_HEIGHT = 2.1;
const GRAVITY = (8 * JUMP_HEIGHT) / (JUMP_SECONDS * JUMP_SECONDS);
const SLIDE_SECONDS = 0.55;
const LAUNCH = 16.4;
const BUFFER_SECONDS = 0.16;
const DARE_SECONDS = 0.38;

/** What stands in the way. way: how to clear it in its own lane; without one, go round. wide: bars the whole street. */
const HAZARDS = {
	truck: { length: 7 }, cart: { length: 2.3 }, low: { way: 'jump' }, scooter: { way: 'jump' }, beam: { way: 'jump', wide: true },
	high: { way: 'slide' }, drone: { way: 'slide' }, boom: { way: 'slide', wide: true },
};

/** A fresh run. The same seed always lays the same street. start: where among the houses it begins. */
export function startRun(seed = 1, start = 0) {
	const run = {
		start, random: seededRandom(seed), level: difficultyAt(0),
		time: 0, distance: 0, speed: 12, over: false,
		lane: 0, x: 0, y: 0, vy: 0, slide: 0, stun: 0, safe: 0,
		wish: null, wishLeft: 0, charge: 0, turbo: 0, chain: 0, smashes: 0,
		boxes: 0, spare: 0, combo: 0, points: 0,
		fed: 0, perfects: 0, rushes: 0, bestCombo: 0, crashes: 0,
		things: [], flights: [], events: [], pathLane: 0, rows: 0, landing: false, nextRowAt: 42,
	};
	layStreet(run);
	return run;
}

export function multiplier(run) {
	return (1 + Math.min(run.combo, MAX_COMBO)) * (run.level.sprint ? 2 : 1);
}

export function scoreOf(run) {
	return Math.floor(run.points + run.distance);
}

/** 'left' | 'right' | 'jump' | 'slide'. At the edge of the road, once more to that side throws. A jump or slide pressed a moment early is kept. */
export function steer(run, move) {
	if (run.over) return;
	if (move === 'left' || move === 'right') {
		const lane = clamp(run.lane + (move === 'left' ? -1 : 1), -1, 1);
		if (lane === run.lane) {
			throwSnack(run, lane);
			return;
		}
		dare(run, run.lane);
		run.lane = lane;
		run.events.push({ type: 'swerve', side: move === 'left' ? -1 : 1 });
	} else {
		run.wish = move;
		run.wishLeft = BUFFER_SECONDS;
	}
}

/** Moves the run on by `dt` seconds. What happened is left in run.events for sound and sparks. */
export function stepRun(run, dt) {
	if (run.over) return;
	run.time = Math.min(RUN_SECONDS, run.time + dt);
	const level = difficultyAt(run.time);
	if (level.index !== run.level.index) run.events.push({ type: 'district', index: level.index });
	if (level.sprint && !run.level.sprint) run.events.push({ type: 'sprint' });
	run.level = level;

	run.stun = Math.max(0, run.stun - dt);
	run.safe = Math.max(0, run.safe - dt);
	if (run.turbo > 0 && (run.turbo -= dt) <= 0) {
		// A moment's grace to find a free lane again.
		run.turbo = 0;
		run.safe = 0.8;
		run.events.push({ type: 'calm' });
	}
	const cruise = level.speed * (run.stun > 0 ? 0.4 : run.turbo > 0 ? 1.14 : 1);
	run.speed += (cruise - run.speed) * Math.min(1, dt * (run.stun > 0 ? 10 : 2.6));
	run.distance += run.speed * dt;

	const toLane = run.lane * LANE_WIDTH - run.x;
	run.x += clamp(toLane, -LANE_SPEED * dt, LANE_SPEED * dt);
	jumpAndSlide(run, dt);
	meetThings(run);
	land(run, dt);
	layStreet(run);

	if (run.time >= RUN_SECONDS) {
		land(run, 1);
		run.over = true;
		run.events.push({ type: 'over' });
	}
}

function jumpAndSlide(run, dt) {
	run.wishLeft -= dt;
	if (run.wishLeft <= 0) run.wish = null;
	const grounded = run.y <= 0 && run.vy <= 0;
	if (run.wish === 'jump' && grounded) {
		run.vy = (4 * JUMP_HEIGHT) / JUMP_SECONDS;
		run.slide = 0;
		run.wish = null;
		run.events.push({ type: 'jump' });
	} else if (run.wish === 'slide') {
		if (grounded) {
			run.slide = SLIDE_SECONDS;
			run.wish = null;
			run.events.push({ type: 'slide' });
		} else {
			run.vy = Math.min(run.vy, -16);
			run.wishLeft = BUFFER_SECONDS;
		}
	}
	run.slide = Math.max(0, run.slide - dt);
	if (run.vy !== 0 || run.y > 0) {
		run.vy -= GRAVITY * dt;
		run.y += run.vy * dt;
		if (run.y <= 0) {
			run.y = 0;
			run.vy = 0;
			run.events.push({ type: 'land' });
		}
	}
}

function meetThings(run) {
	for (const thing of run.things) {
		if (thing.done) continue;
		const ahead = thing.at - run.distance;
		if (thing.kind === 'window') passWindow(run, thing, ahead);
		if (thing.done || ahead > 1.2) continue;
		const beside = Math.abs(run.x - thing.lane * LANE_WIDTH);
		if (thing.kind === 'box') catchBox(run, thing, ahead, beside);
		else if (thing.kind === 'ramp') takeRamp(run, thing, ahead, beside);
		else if (thing.kind !== 'window') hitHazard(run, thing, ahead, beside);
	}
	run.things = run.things.filter((thing) => thing.at + (thing.length ?? 0) > run.distance - 9);
}

/** A full bag still pays: each spare box more than the last. A rush order pays most. */
function catchBox(run, box, ahead, beside) {
	// In a turbo every box on the street flies to him.
	if (run.turbo > 0 || (beside < 1.15 && Math.abs(box.y - (run.y + 0.8)) < 1.5)) {
		box.done = true;
		box.taken = true;
		if (run.boxes === MAX_BOXES) run.spare += 1;
		else run.boxes += 1;
		if (box.rush) run.rushes += 1;
		const points = (box.rush ? POINTS.rush : POINTS.box + SPARE_BONUS * Math.min(run.spare, 5)) * multiplier(run);
		run.points += points;
		run.events.push({ type: 'catch', boxes: run.boxes, points, rush: !!box.rush, spare: run.spare });
		if (box.rush && run.turbo <= 0 && ++run.charge === TURBO_CHARGE) {
			run.turbo = TURBO_SECONDS;
			run.charge = run.chain = 0;
			run.events.push({ type: 'turbo' });
		}
	} else if (ahead < -1) box.done = true;
}

/** The next owl a snack can still reach, on one side or on either, and how many seconds away. */
export function nextOwl(run, side = null) {
	const seconds = (thing) => (thing.at - run.distance) / run.speed;
	const window = run.things.find((thing) => thing.kind === 'window' && !thing.done && (side === null || thing.side === side) && seconds(thing) > LATEST);
	return window && { window, side: window.side, seconds: seconds(window) };
}

/** A snack goes out to the next window on that side. Too soon and it lands on the pavement. */
function throwSnack(run, side) {
	if (run.turbo > 0 || run.stun > 0) return;
	const owl = nextOwl(run, side);
	if (!owl || owl.seconds > NOBODY) return;
	if (run.boxes === 0) run.events.push({ type: 'empty' });
	else fling(run, owl.window, Math.abs(owl.seconds - AIM) < PERFECT, owl.seconds > FAR);
}

function fling(run, window, perfect, short) {
	run.boxes -= 1;
	run.spare = 0;
	window.done = !short;
	run.flights.push({ window, side: window.side, at: short ? window.at - run.speed * 0.3 : window.at, age: 0, perfect, short });
	run.events.push({ type: 'throw', side: window.side });
}

/** In a turbo every window he passes gets its snack. An owl left hungry while he has some costs a step of the combo. */
function passWindow(run, window, ahead) {
	if (run.turbo > 0 && run.boxes > 0 && ahead < run.speed * AIM) fling(run, window, false, false);
	else if (ahead <= 0) {
		window.done = true;
		if (run.boxes === 0 || run.combo === 0) return;
		run.combo = Math.min(run.combo, MAX_COMBO) - 1;
		run.events.push({ type: 'missed', side: window.side });
	}
}

function land(run, dt) {
	for (const flight of run.flights) {
		flight.age += dt;
		if (flight.age < THROW_SECONDS) continue;
		const { window, side, perfect, short } = flight;
		if (short) {
			run.events.push({ type: 'short', side, at: flight.at });
			continue;
		}
		const points = POINTS.owlFed * (perfect ? 2 : 1) * multiplier(run);
		run.points += points;
		run.fed += 1;
		if (perfect) run.perfects += 1;
		run.combo += 1;
		run.bestCombo = Math.max(run.bestCombo, run.combo);
		window.fed = run.time;
		run.events.push({ type: 'deliver', side, at: window.at, points, perfect, combo: run.combo, last: window.last, full: run.combo === MAX_COMBO });
	}
	run.flights = run.flights.filter((flight) => flight.age < THROW_SECONDS);
}
function takeRamp(run, ramp, ahead, beside) {
	if (ahead > 0) return;
	ramp.done = true;
	if (beside > 1.15 || run.y > 0.6) return;
	run.vy = LAUNCH;
	run.slide = 0;
	run.events.push({ type: 'jump', ramp: true });
}

function hitHazard(run, hazard, ahead, beside) {
	const passed = ahead + (hazard.length ?? 0) < -0.3;
	if (passed) {
		hazard.done = true;
		if (hazard.dared) closeCall(run, hazard);
		return;
	}
	if (ahead > 0.3 || (beside > 1.25 && !hazard.wide) || run.safe > 0) return;
	if (hazard.way === 'jump' && run.y > 0.7) return;
	if (hazard.way === 'slide' && run.slide > 0) return;
	if (run.turbo <= 0 && run.time > RUN_SECONDS - CLEAR_SECONDS) return; // nobody falls on the finish line
	hazard.done = true;
	hazard.smashed = true;
	if (run.turbo > 0) {
		run.smashes += 1;
		run.chain += 1;
		const points = POINTS.smash * run.chain * multiplier(run);
		run.points += points;
		run.events.push({ type: 'smash', points, chain: run.chain });
		return;
	}
	run.events.push({ type: 'crash', boxes: run.boxes });
	run.boxes = run.spare = 0;
	halveCombo(run);
	run.crashes += 1;
	run.stun = 0.55;
	run.safe = 1.3;
}

function halveCombo(run) {
	run.combo = Math.floor(Math.min(run.combo, MAX_COMBO) / 2);
}

/** In a turbo: what to steer into. The next hazard he can still smash; of two side by side, the one nearer his lane. */
export function nextToSmash(run) {
	if (run.turbo <= 0) return undefined;
	const far = (thing) => thing.at - run.distance + (thing.wide ? 0 : Math.abs(thing.lane - run.lane) * 2);
	return run.things.filter((thing) => canSmash(run, thing)).sort((a, b) => far(a) - far(b))[0];
}

/** Whether he can be in its lane, and it before him, while the turbo and the minute last. The bounds are those of hitHazard. */
function canSmash(run, thing) {
	const ahead = thing.at - run.distance;
	if (thing.length === undefined || thing.done || ahead <= 0 || ahead > 60) return false;
	const across = thing.wide ? 0 : Math.max(0, Math.abs(thing.lane * LANE_WIDTH - run.x) - 1.25) / LANE_SPEED;
	const moving = thing.wide || thing.lane === run.lane ? 0 : REACT_SECONDS;
	const from = Math.max((ahead - 0.3) / run.speed, across + moving, run.safe);
	const to = Math.min((ahead + (thing.length || 0.3)) / run.speed, run.turbo, RUN_SECONDS - run.time);
	// A jump or a slide already begun may carry him past it.
	const above = (t) => run.y + run.vy * t - (GRAVITY * t * t) / 2 > 0.7;
	if (thing.way === 'jump' && run.y > 0 && above(from) && above(to)) return false;
	if (thing.way === 'slide' && run.slide > to) return false;
	return from < to;
}

/** Leaving a lane just before its hazard arrives is a close call. */
function dare(run, lane) {
	if (run.safe > 0 || run.turbo > 0) return;
	for (const thing of run.things) {
		if (thing.done || thing.length === undefined || thing.wide || thing.lane !== lane) continue;
		const left = (thing.at - run.distance) / run.speed;
		if (left > 0 && left < DARE_SECONDS) thing.dared = true;
	}
}

function closeCall(run, hazard) {
	const points = POINTS.close * multiplier(run);
	run.points += points;
	run.events.push({ type: 'close', points, side: Math.sign(hazard.lane * LANE_WIDTH - run.x) || 1 });
}

/** Lays rows of hazards, boxes and windows. One lane, the safe path, is always open; the owls do not care where it is. */
function layStreet(run) {
	while (run.nextRowAt < run.distance + VIEW_AHEAD) {
		const arrival = run.time + (run.nextRowAt - run.distance) / Math.max(20, run.level.speed);
		const level = difficultyAt(arrival);
		const gap = level.speed * level.rowSeconds;
		if (arrival < RUN_SECONDS - CLEAR_SECONDS) layRow(run, run.nextRowAt, gap, level);
		run.nextRowAt += gap;
	}
	// A crash brings the finish nearer: take away what now stands before it, while it is too far off to be seen going.
	const left = RUN_SECONDS - run.time;
	if (left > 4) return;
	const clear = run.distance + Math.max(UNSEEN, (left - CLEAR_SECONDS) * run.level.speed);
	run.things = run.things.filter((thing) => thing.length === undefined || thing.at < clear);
}

function layRow(run, at, gap, level) {
	const { random } = run;
	run.rows += 1;
	if (random() < 0.72) run.pathLane = stepAside(run.pathLane, random);
	const path = run.pathLane;
	const isStop = run.rows % 3 === 0;
	const landing = run.landing;
	run.landing = false;
	const oneOf = (list) => list[Math.floor(random() * list.length)];

	// Some rows bar the whole street: only over or under.
	if (!isStop && !landing && random() < level.wide.length * 0.12) {
		const { way } = addHazard(run, at, 0, oneOf(level.wide));
		layLine(run, path, at, gap, way === 'jump');
		return;
	}

	const side = isStop ? (path !== 0 && random() < 0.55 ? path : random() < 0.5 ? -1 : 1) : 0;
	const hazards = [];
	for (const lane of [-1, 0, 1]) {
		if (lane === path || random() > level.crowd) continue;
		const hazard = addHazard(run, at, lane, oneOf(random() < 0.5 && !(isStop && lane === side) ? level.block : random() < 0.5 ? level.leap : level.duck));
		// Oncoming scooters may still change lanes, but never out of the safe one, nor through a neighbour.
		if (hazard.kind === 'scooter') hazard.from = oneOf([-1, 0, 1].filter((other) => other !== path && Math.abs(other - lane) < 2));
		hazards.push(hazard);
		if (hazards.length > 1) for (const each of hazards) delete each.from;
	}
	layRush(run, hazards.filter((hazard) => Math.abs(hazard.lane - path) === 1 && (!hazard.way || !isStop)), level);

	if (isStop) layWindows(run, at, gap, side, level);
	else if (random() < level.ramp) {
		// A ramp, and boxes along the flight. Nothing asks for a move where he lands.
		run.things.push({ kind: 'ramp', lane: path, at });
		for (const t of [0.22, 0.38, 0.54]) run.things.push({ kind: 'box', lane: path, at: at + level.speed * t, y: 0.8 + LAUNCH * t - 23.3 * t * t });
		run.landing = true;
		return;
	} else if (!landing && (random() < level.trick || hazards.length === 0)) {
		const { way } = addHazard(run, at, path, oneOf(random() < 0.55 ? level.leap : level.duck));
		layLine(run, path, at, gap, way === 'jump');
		return;
	}
	layLine(run, path, at, gap);
}

/** Hungry owls in a row, one tap after the other. */
function layWindows(run, at, gap, side, { owls }) {
	const many = owls - (run.random() < 0.4 ? 1 : 0);
	for (let i = 0; i < many; i++) run.things.push({ kind: 'window', side, lane: side * 1.85, at: besideLamp(run.start + at + gap * (0.42 + 0.38 * i), side) - run.start, last: i === many - 1 });
}

/** A line of boxes leads out of the row along the lane that was safe. */
function layLine(run, path, at, gap, over) {
	if (over) run.things.push({ kind: 'box', lane: path, at, y: 2.5 });
	const line = run.random() < 0.6 ? 2 : 1;
	for (let i = 0; i < line; i++) {
		run.things.push({ kind: 'box', lane: path, at: at + gap * (0.36 + 0.13 * i), y: 0.8 });
	}
}

/** Rush orders stand in danger, one lane off the safe path. */
function layRush(run, hazards, level) {
	if (run.random() > level.rush || hazards.length === 0) return;
	const { way, lane, at } = hazards[Math.floor(run.random() * hazards.length)];
	// Before a gantry, not in it: the box is taller than the gap.
	const ahead = !way ? level.speed * 0.36 : way === 'slide' ? 1.4 : 0;
	run.things.push({ kind: 'box', rush: true, lane, at: at - ahead, y: way === 'jump' ? 2.5 : 0.8 });
}

function addHazard(run, at, lane, kind) {
	const hazard = { kind, lane, at, length: 0, ...HAZARDS[kind] };
	run.things.push(hazard);
	return hazard;
}

function stepAside(lane, random) {
	if (lane !== 0) return 0;
	return random() < 0.5 ? -1 : 1;
}

/** Mulberry32: a small seeded generator. */
export function seededRandom(seed) {
	let state = seed >>> 0;
	return () => {
		state = (state + 0x6d2b79f5) >>> 0;
		let t = state;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

function clamp(value, low, high) {
	return Math.min(high, Math.max(low, value));
}

// The houses, one every ten metres on both sides: the rules and the pictures agree here on where they stand.
export const PLOT = 10;
export const SHOP_KINDS = 6;
/** Where along its front each kind of shop has its street lamp. */
const LAMPS = [5.2, 5, 3.6, 5.4, 4.7, 5];

export function hash(a, b = 0) {
	let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263);
	h = Math.imul(h ^ (h >>> 13), 1274126177);
	return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function shopAt(plot, side) {
	const order = [0, 3, 1, 4, 2, 5];
	const shift = Math.floor(hash(Math.floor(plot / 6), side) * 2) * 2;
	return order[(((plot + shift + (side > 0 ? 3 : 0)) % 6) + 6) % 6];
}

/** The nearest place on the kerb with no street lamp in the way. */
export function besideLamp(at, side) {
	const plot = Math.floor(at / PLOT);
	const lamp = LAMPS[shopAt(plot, side)];
	const post = plot * PLOT + (side > 0 ? lamp : PLOT - lamp);
	return Math.abs(at - post) < 1.3 ? post + (at < post ? -1.3 : 1.3) : at;
}
