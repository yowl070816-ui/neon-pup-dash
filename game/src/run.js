// One delivery run as plain data: no canvas, clock or DOM, so Node can play it too (tools/playtest.ts).
import { RUN_SECONDS, difficultyAt } from './difficulty.js';

export const LANE_WIDTH = 2.3;
export const MAX_BOXES = 5;
export const MAX_COMBO = 8;
/** Three rush orders start a turbo: every hazard he smashes pays more than the last. */
export const TURBO_CHARGE = 3;
export const TURBO_SECONDS = 4.5;

const VIEW_AHEAD = 150;
const LANE_SPEED = 17;
const JUMP_SECONDS = 0.6;
const JUMP_HEIGHT = 2.1;
const SLIDE_SECONDS = 0.55;
const LAUNCH = 16.4;
const BUFFER_SECONDS = 0.16;
const DARE_SECONDS = 0.38;
const POINTS = { box: 10, spare: 15, rush: 200, door: 100, close: 75, smash: 60 };

/** What stands in the way. way: how to clear it in its own lane; without one, go round. wide: bars the whole street. */
const HAZARDS = {
	truck: { length: 7 }, cart: { length: 2.3 }, low: { way: 'jump' }, scooter: { way: 'jump' }, beam: { way: 'jump', wide: true },
	high: { way: 'slide' }, drone: { way: 'slide' }, boom: { way: 'slide', wide: true },
};

/** A fresh run. The same seed always lays the same street. */
export function startRun(seed = 1) {
	const run = {
		random: seededRandom(seed), level: difficultyAt(0),
		time: 0, distance: 0, speed: 12, over: false,
		lane: 0, x: 0, y: 0, vy: 0, slide: 0, stun: 0, safe: 0,
		wish: null, wishLeft: 0, charge: 0, turbo: 0, chain: 0, smashes: 0,
		boxes: 0, spare: 0, combo: 0, points: 0,
		delivered: 0, drops: 0, rushes: 0, bestCombo: 0, crashes: 0,
		things: [], events: [], pathLane: 0, rows: 0, landing: false, nextRowAt: 42,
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

/** 'left' | 'right' | 'jump' | 'slide'. A jump or slide pressed a moment early is kept. */
export function steer(run, move) {
	if (run.over) return;
	if (move === 'left' || move === 'right') {
		const lane = clamp(run.lane + (move === 'left' ? -1 : 1), -1, 1);
		if (lane === run.lane) return;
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
	layStreet(run);

	if (run.time >= RUN_SECONDS) {
		run.over = true;
		run.events.push({ type: 'over' });
	}
}

function jumpAndSlide(run, dt) {
	const gravity = (8 * JUMP_HEIGHT) / (JUMP_SECONDS * JUMP_SECONDS);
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
		run.vy -= gravity * dt;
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
		if (ahead > 1.2) continue;
		const beside = Math.abs(run.x - thing.lane * LANE_WIDTH);
		if (thing.kind === 'box') catchBox(run, thing, ahead, beside);
		else if (thing.kind === 'drop') reachDoorstep(run, thing, ahead, beside);
		else if (thing.kind === 'ramp') takeRamp(run, thing, ahead, beside);
		else hitHazard(run, thing, ahead, beside);
	}
	run.things = run.things.filter((thing) => thing.at + (thing.length ?? 0) > run.distance - 9);
}

/** A full tray still pays: each spare box more than the last. A rush order pays most. */
function catchBox(run, box, ahead, beside) {
	// In a turbo every box on the street flies to him.
	if (run.turbo > 0 || (beside < 1.15 && Math.abs(box.y - (run.y + 0.8)) < 1.5)) {
		box.done = true;
		box.taken = true;
		if (run.boxes === MAX_BOXES) run.spare += 1;
		else run.boxes += 1;
		if (box.rush) run.rushes += 1;
		const points = (box.rush ? POINTS.rush : POINTS.box + POINTS.spare * run.spare) * multiplier(run);
		run.points += points;
		run.events.push({ type: 'catch', boxes: run.boxes, points, rush: !!box.rush, spare: run.spare });
		if (box.rush && run.turbo <= 0 && ++run.charge === TURBO_CHARGE) {
			run.turbo = TURBO_SECONDS;
			run.charge = run.chain = 0;
			run.events.push({ type: 'turbo' });
		}
	} else if (ahead < -1) box.done = true;
}

function reachDoorstep(run, drop, ahead, beside) {
	if (ahead > 0) return;
	drop.done = true;
	if (run.boxes === 0) return;
	if (beside < 1.3 || run.turbo > 0) {
		const points = POINTS.door * run.boxes * multiplier(run);
		run.points += points;
		run.delivered += run.boxes;
		run.drops += 1;
		run.combo += 1;
		run.bestCombo = Math.max(run.bestCombo, run.combo);
		drop.taken = true;
		run.events.push({ type: 'deliver', boxes: run.boxes, points, combo: run.combo, full: run.combo === MAX_COMBO });
		run.boxes = run.spare = 0;
	} else {
		if (run.combo > 0) run.events.push({ type: 'missed' });
		halveCombo(run);
	}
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

/** Lays rows of hazards, boxes and doorsteps. One lane, the safe path, is always open. */
function layStreet(run) {
	while (run.nextRowAt < run.distance + VIEW_AHEAD) {
		const arrival = run.time + (run.nextRowAt - run.distance) / Math.max(20, run.level.speed);
		const level = difficultyAt(arrival);
		const gap = level.speed * level.rowSeconds;
		layRow(run, run.nextRowAt, gap, level);
		run.nextRowAt += gap;
	}
}

function layRow(run, at, gap, level) {
	const { random } = run;
	run.rows += 1;
	if (random() < 0.72) run.pathLane = stepAside(run.pathLane, random);
	const path = run.pathLane;
	const isDrop = run.rows % level.dropEvery === 0;
	const landing = run.landing;
	run.landing = false;
	const oneOf = (list) => list[Math.floor(random() * list.length)];

	// Some rows bar the whole street: only over or under.
	if (!isDrop && !landing && random() < level.wide.length * 0.12) {
		const { way } = addHazard(run, at, 0, oneOf(level.wide));
		layLine(run, path, at, gap, way === 'jump');
		return;
	}

	const hazards = [];
	for (const lane of [-1, 0, 1]) {
		if (lane === path || random() > level.crowd) continue;
		const hazard = addHazard(run, at, lane, oneOf(random() < 0.5 ? level.block : random() < 0.5 ? level.leap : level.duck));
		// Oncoming scooters may still change lanes, but never out of the safe one, nor through a neighbour.
		if (hazard.kind === 'scooter') hazard.from = oneOf([-1, 0, 1].filter((other) => other !== path && Math.abs(other - lane) < 2));
		hazards.push(hazard);
		if (hazards.length > 1) for (const each of hazards) delete each.from;
	}
	layRush(run, hazards.filter((hazard) => Math.abs(hazard.lane - path) === 1 && (!hazard.way || !isDrop)), level);

	if (isDrop) {
		run.things.push({ kind: 'drop', lane: path, at });
	} else if (random() < level.ramp) {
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
