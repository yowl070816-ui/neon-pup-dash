// One delivery run as plain data: no canvas, clock or DOM, so Node can play it too (tools/playtest.ts).
import { RUN_SECONDS, difficultyAt } from './risingDifficulty.js';

/** What each thing pays, before the combo multiplies it. */
const POINTS = { box: 10, rush: 200, owlFed: 150, close: 75, smash: 60, move: 120, sky: 45, allStars: 400 };
/** More for every box in a row that a full bag has no room for. */
const SPARE_BONUS = 15;
export const LANE_WIDTH = 2.3;
export const MAX_BOXES = 5;
export const MAX_COMBO = 8;
/** Three rush orders start a turbo: every hazard he smashes pays more than the last. */
export const TURBO_CHARGE = 3;
export const TURBO_SECONDS = 4.5;
const TURBO_SPEED = 1.14;
/** Only a rider who has touched a key this lately earns anything: standing still wins neither metres, boxes nor a turbo. */
const AWAKE_SECONDS = 4;
/** Owls he fed by hand fly along with him. This many can lift him: jump, and once more in the air. */
export const CREW = 4;
export const LIFT_SECONDS = 3.3;
export const LIFT_HEIGHT = 4;
/** They grab his bag and climb until the cords are taut: only then does he go up. */
export const GRAB_SECONDS = 0.26;
/** Stars hang in the sky for him, from so long after he takes off, so far apart: three to a lane, one on the way to the next. A power waits behind the last. */
const STARS = { first: 0.82, every: 0.145, many: 15 };
/** What he finds on the way and has for a while. A shield stays until something hits it. */
export const POWERS = ['magnet', 'shield', 'double'];
export const POWER_SECONDS = 6;
const POWER_ROWS = { first: 8, every: 11, last: RUN_SECONDS - 5 };
/** Down in the air dives: where he lands, everything this close ahead is thrown out of the way. */
const DIVE_SPEED = 32;
const DIVE_REACH = 0.6;
/** A throw is perfect this many seconds before he passes the window. */
export const AIM = 0.36;
const PERFECT = 0.075;
/** Three beats count a throw in, the last on the perfect moment: seconds before it. */
const BEATS = [0.5, 0.25, 0];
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
/** What he ran into stays this long: it is still in the air. */
const FLYING_SECONDS = 1.2;

const VIEW_AHEAD = 150;
const LANE_SPEED = 17;
const JUMP_SECONDS = 0.6;
const JUMP_HEIGHT = 2.1;
const GRAVITY = (8 * JUMP_HEIGHT) / (JUMP_SECONDS * JUMP_SECONDS);
const SLIDE_SECONDS = 0.55;
const LAUNCH = 16.4;
const BUFFER_SECONDS = 0.16;
const DARE_SECONDS = 0.38;
/** So long before it arrives, a hazard in his lane is counted down. */
const DANGER_SECONDS = 1.1;
/** Two keys take longer. */
const FAR_DODGE_SECONDS = 0.8;
/** Room behind one hazard to slip in before the next. */
const SLIP_SECONDS = 0.2;

/**
 * What stands in the way. way: how to clear it in its own lane; without one, go round. wide: bars the whole street.
 * A steamer tower falls over into a second lane, its span.
 */
const HAZARDS = {
	truck: { length: 7 }, cart: { length: 2.3 }, crab: { length: 1.8 },
	low: { way: 'jump' }, scooter: { way: 'jump' }, steamer: { way: 'jump' }, roller: { way: 'jump' }, beam: { way: 'jump', wide: true },
	high: { way: 'slide' }, drone: { way: 'slide' }, claw: { way: 'slide' }, boom: { way: 'slide', wide: true },
};
/** These come in from a lane beside their own, and these are heard a second before they are met. */
const SIDLING = ['scooter', 'crab'];
const HEARD = ['steamer', 'crab', 'claw', 'roller'];
const HEARD_SECONDS = 1;
/** From one hazard of a series to the next: time to land and look, not to rest. */
const SERIES_SECONDS = 0.66;
/** So long before its first hazard a series is announced. */
const SERIES_NOTICE = 1.5;

/** A fresh run. The same seed always lays the same street. start: where among the houses it begins. */
export function startRun(seed = 1, start = 0) {
	const run = {
		start, random: seededRandom(seed), level: difficultyAt(0),
		time: 0, distance: 0, ridden: 0, speed: 12, over: false,
		lane: 0, x: 0, y: 0, vy: 0, slide: 0, stun: 0, safe: 0,
		wish: null, wishLeft: 0, pressed: -9, charge: 0, turbo: 0, chain: 0, smashes: 0,
		crew: 0, lift: 0, aloft: false, diving: false, lifts: 0, dives: 0, stars: 0,
		magnet: 0, double: 0, shield: false, powers: 0, luck: seededRandom(seed ^ 0x5eed), lastPower: null, nextPower: POWER_ROWS.first,
		boxes: 0, spare: 0, combo: 0, points: 0,
		fed: 0, perfects: 0, rushes: 0, bestCombo: 0, crashes: 0, bumps: [], closeCalls: 0, handFed: false,
		things: [], flights: [], events: [], pathLane: 0, rows: 0, windows: Math.abs(Math.floor(seed)), pace: 0, swerved: -9, landing: false, nextRowAt: 42,
	};
	layStreet(run);
	return run;
}

export function multiplier(run) {
	return (1 + Math.min(run.combo, MAX_COMBO)) * (run.level.sprint ? 2 : 1) * (run.double > 0 ? 2 : 1);
}

export function scoreOf(run) {
	return Math.floor(run.points + run.ridden);
}

/** 'left' | 'right' | 'jump' | 'slide'. At the edge of the road, once more to that side throws. A jump or slide pressed a moment early is kept. */
export function steer(run, move) {
	if (run.over) return;
	run.pressed = run.time;
	if (move === 'left' || move === 'right') {
		const lane = clamp(run.lane + (move === 'left' ? -1 : 1), -1, 1);
		if (lane === run.lane) {
			throwSnack(run, lane);
			return;
		}
		dare(run, run.lane, lane);
		run.lane = lane;
		run.swerved = run.time;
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
	for (const power of ['magnet', 'double']) {
		if (run[power] > 0 && (run[power] = Math.max(0, run[power] - dt)) === 0) run.events.push({ type: 'powerOff', power });
	}
	const cruise = level.speed * (run.stun > 0 ? 0.4 : run.turbo > 0 ? TURBO_SPEED : 1);
	run.speed += (cruise - run.speed) * Math.min(1, dt * (run.stun > 0 ? 10 : 2.6));
	run.distance += run.speed * dt;
	if (isAwake(run)) run.ridden += run.speed * dt;

	const toLane = run.lane * LANE_WIDTH - run.x;
	run.x += clamp(toLane, -LANE_SPEED * dt, LANE_SPEED * dt);
	jumpAndSlide(run, dt);
	meetThings(run);
	countIn(run);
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
	if (run.wish === 'jump' && !grounded && (run.vy > 0 || run.y > 0.7) && canLift(run)) takeOff(run);
	if (run.lift > 0) {
		fly(run, dt);
		return;
	}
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
			if (run.aloft) dive(run);
			else {
				run.vy = Math.min(run.vy, -16);
				run.wishLeft = BUFFER_SECONDS;
			}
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
			if (run.diving) strike(run);
			if (run.aloft) run.safe = Math.max(run.safe, 0.7); // a moment to find a free lane
			run.aloft = run.diving = false;
		}
	}
}

/** Whether the owls he fed can carry him now. */
export function canLift(run) {
	return run.crew === CREW && !run.aloft && run.turbo <= 0 && run.stun <= 0 && run.time < RUN_SECONDS - LIFT_SECONDS - 0.8;
}

/** The owls take him by the bag and up over the whole street, along a trail of stars only they know of. */
function takeOff(run) {
	run.wish = null;
	run.crew = 0;
	run.lift = LIFT_SECONDS;
	run.aloft = true;
	run.lifts += 1;
	run.slide = 0;
	run.stars = 0;
	let lane = run.lane;
	const spot = (i) => ({ sky: true, at: run.distance + run.speed * (STARS.first + STARS.every * i), y: LIFT_HEIGHT + 0.8 + 0.4 * Math.sin(i * 0.55) });
	for (let i = 0; i < STARS.many; i++) {
		const was = lane;
		if (i % 4 === 3) lane = lane ? 0 : run.luck() < 0.5 ? -1 : 1;
		run.things.push({ kind: 'box', lane: (was + lane) / 2, ...spot(i) });
	}
	run.things.push({ ...newPower(run), lane, ...spot(STARS.many + 0.8) });
	run.events.push({ type: 'lift' });
}

function fly(run, dt) {
	run.lift -= dt;
	const since = LIFT_SECONDS - run.lift;
	if (since < GRAB_SECONDS) run.vy += (-1.4 - run.vy) * Math.min(1, dt * 16);
	// Hauled up on cords he goes a little too high, comes back, and rises with every beat of their wings.
	else run.vy += ((LIFT_HEIGHT + 0.09 * Math.sin(since * 9.7) - run.y) * 34 - run.vy * 6.8) * dt;
	run.y = Math.max(0.3, run.y + run.vy * dt);
	if (run.wish === 'slide') dive(run);
	else if (run.lift <= 0) {
		run.vy = 0;
		run.events.push({ type: 'letGo' });
	}
	run.lift = Math.max(0, run.lift);
}

function dive(run) {
	run.wish = null;
	run.lift = 0;
	if (run.diving) return;
	run.diving = true;
	run.dives += 1;
	run.vy = -DIVE_SPEED;
	run.events.push({ type: 'dive' });
}

/** He comes down like a hammer: what stands close ahead, in any lane, flies. */
function strike(run) {
	run.chain = 0;
	for (const thing of run.things) {
		const ahead = thing.at - run.distance;
		if (thing.length === undefined || thing.done || ahead + thing.length < -0.5 || ahead > run.speed * DIVE_REACH) continue;
		smash(run, thing);
	}
	run.events.push({ type: 'strike', many: run.chain });
	run.chain = 0;
}

function meetThings(run) {
	for (const thing of run.things) {
		if (thing.done) continue;
		const ahead = thing.at - run.distance;
		if (thing.kind === 'window') passWindow(run, thing, ahead);
		if (!thing.heard && HEARD.includes(thing.kind) && ahead < run.speed * Math.min(HEARD_SECONDS, RUN_SECONDS - CLEAR_SECONDS - run.time)) {
			thing.heard = true;
			run.events.push({ type: 'near', kind: thing.kind, side: thing.series && thing.way ? 0 : Math.sign(thing.lane * LANE_WIDTH - run.x) });
		}
		if (thing.done || ahead > 1.2) continue;
		const beside = besideOf(run, thing);
		if (thing.kind === 'box') catchBox(run, thing, ahead, beside);
		else if (thing.kind === 'power') takePower(run, thing, ahead, beside);
		else if (thing.kind === 'ramp') takeRamp(run, thing, ahead, beside);
		else if (thing.kind !== 'window') hitHazard(run, thing, ahead, beside);
	}
	run.things = run.things.filter((thing) => thing.at + (thing.length ?? 0) > run.distance - 9 || run.time - thing.smashed < FLYING_SECONDS);
}

/** Whether it stands in this lane, which of its lanes is nearest, and how far to the side of it he is. */
export const bars = (thing, lane) => !!thing.wide || thing.lane === lane || thing.span === lane;
export const nearestLane = ({ lane, span = lane }, to) => (Math.abs(span - to) < Math.abs(lane - to) ? span : lane);
const besideOf = (run, { lane, span = lane }) => Math.max(0, Math.abs(run.x - ((lane + span) / 2) * LANE_WIDTH) - (Math.abs(lane - span) / 2) * LANE_WIDTH);

const isAwake = (run) => (run.time - run.pressed < AWAKE_SECONDS ? 1 : 0);

/** A full bag still pays: each spare box more than the last. A rush order pays most. */
function catchBox(run, box, ahead, beside) {
	// In a turbo every box on the street flies to him, with a magnet every golden one. What hangs in the sky does not come down.
	const off = Math.abs(box.y - (run.y + 0.8));
	if ((run.turbo > 0 && !box.sky) || (run.magnet > 0 && !box.rush && off < 2.8) || (beside < 1.15 && off < 1.5)) {
		box.done = true;
		box.taken = true;
		if (run.boxes < MAX_BOXES) run.boxes += 1;
		else if (!box.sky) run.spare += 1;
		const full = !!box.sky && ++run.stars === STARS.many;
		if (box.rush) run.rushes += 1;
		const points = (box.rush ? POINTS.rush : box.sky ? POINTS.sky + (full ? POINTS.allStars : 0) : POINTS.box + SPARE_BONUS * Math.min(run.spare, 5)) * multiplier(run) * isAwake(run);
		run.points += points;
		run.events.push({ type: 'catch', boxes: run.boxes, points, rush: !!box.rush, sky: !!box.sky, row: run.stars, full, spare: run.spare });
		if (box.rush && run.turbo <= 0 && isAwake(run) && ++run.charge === TURBO_CHARGE) {
			run.turbo = TURBO_SECONDS;
			run.charge = run.chain = 0;
			run.events.push({ type: 'turbo' });
		}
	} else if (ahead < -1) box.done = true;
}

function takePower(run, thing, ahead, beside) {
	if (beside < 1.15 && Math.abs(thing.y - (run.y + 0.8)) < 1.7) {
		thing.done = thing.taken = true;
		run.powers += 1;
		run[thing.power] = thing.power === 'shield' ? true : POWER_SECONDS;
		run.events.push({ type: 'power', power: thing.power });
	} else if (ahead < -1) thing.done = true;
}

/** Never the same twice in a row. */
function newPower(run) {
	const choice = POWERS.filter((power) => power !== run.lastPower);
	run.lastPower = choice[Math.floor(run.luck() * choice.length)];
	return { kind: 'power', power: run.lastPower };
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
	else fling(run, owl.window, owl.seconds - AIM, owl.seconds > FAR);
}

/** For whoever stands on the owl's side with a snack to throw. Coming over late, he hears only the beats still ahead. */
function countIn(run) {
	const owl = run.lane !== 0 && run.boxes > 0 && run.turbo <= 0 && run.stun <= 0 && nextOwl(run, run.lane);
	if (!owl) return;
	const left = owl.seconds - AIM;
	const beats = BEATS.filter((beat) => left <= beat).length;
	if (beats > (owl.window.beats ?? 0) && left > BEATS[beats - 1] - 0.04) run.events.push({ type: 'beat', beat: beats, side: owl.side, fed: run.fed });
	owl.window.beats = beats;
}

/** off: seconds before the perfect moment, less than nothing after it. A turbo throws by itself and has none. */
function fling(run, window, off, short) {
	const perfect = off !== null && Math.abs(off) < PERFECT;
	run.boxes -= 1;
	run.spare = 0;
	window.done = !short;
	run.flights.push({ window, side: window.side, at: short ? window.at - run.speed * 0.3 : window.at, age: 0, off, perfect, short });
	run.events.push({ type: 'throw', side: window.side });
}

/** In a turbo every window he passes gets its snack. An owl left hungry while he has some costs a step of the combo. */
function passWindow(run, window, ahead) {
	if (run.turbo > 0 && run.boxes > 0 && ahead < run.speed * AIM) fling(run, window, null, false);
	else if (ahead <= 0) {
		window.done = true;
		if (run.boxes === 0 || run.combo === 0 || run.aloft) return; // from up there he cannot see them all
		run.combo = Math.min(run.combo, MAX_COMBO) - 1;
		run.events.push({ type: 'missed', side: window.side });
	}
}

function land(run, dt) {
	for (const flight of run.flights) {
		flight.age += dt;
		if (flight.age < THROW_SECONDS) continue;
		const { window, side, off, perfect, short } = flight;
		if (short) {
			run.events.push({ type: 'short', side, at: flight.at });
			continue;
		}
		const points = POINTS.owlFed * (perfect ? 2 : 1) * multiplier(run);
		run.points += points;
		run.fed += 1;
		if (perfect) run.perfects += 1;
		if (off !== null) {
			// By his own throw, not by a turbo's: she comes along.
			run.handFed = true;
			if (!run.aloft && run.crew < CREW && ++run.crew === CREW) run.events.push({ type: 'crew' });
		}
		run.combo += 1;
		run.bestCombo = Math.max(run.bestCombo, run.combo);
		window.fed = run.time;
		run.events.push({ type: 'deliver', side, number: window.number, at: window.at, points, off, perfect, combo: run.combo, last: window.last, full: run.combo === MAX_COMBO });
	}
	run.flights = run.flights.filter((flight) => flight.age < THROW_SECONDS);
}
function takeRamp(run, ramp, ahead, beside) {
	if (ahead > 0) return;
	ramp.done = true;
	if (beside > 1.15 || run.y > 0.6 || run.aloft) return;
	run.vy = LAUNCH;
	run.slide = 0;
	run.events.push({ type: 'jump', ramp: true });
}

function hitHazard(run, hazard, ahead, beside) {
	const passed = ahead + (hazard.length ?? 0) < -0.3;
	if (passed) {
		hazard.done = true;
		if (hazard.dared) closeCall(run, hazard);
		if (hazard.series && !hazard.way && run.time - run.swerved > SERIES_NOTICE) hazard.series.stood = 1;
		if (hazard.closes) finishSeries(run, hazard.series);
		return;
	}
	if (ahead > 0.3 || (beside > 1.25 && !hazard.wide)) return;
	if (run.safe > 0) hazard.ghost = true; // he is in it already, so it cannot hurt him a moment later either
	if (run.safe > 0 || run.aloft || hazard.ghost) {
		if (hazard.series) hazard.series.broken = true;
		return;
	}
	if (hazard.way === 'jump' && run.y > 0.7) return;
	if (hazard.way === 'slide' && run.slide > 0) return;
	if (run.turbo > 0) {
		smash(run, hazard);
		return;
	}
	hazard.done = true;
	hazard.smashed = run.time;
	if (hazard.series) hazard.series.broken = true;
	if (run.time > RUN_SECONDS - CLEAR_SECONDS) return; // nobody falls on the finish line: he bursts through
	if (run.shield) {
		run.shield = false;
		run.safe = 1;
		run.events.push({ type: 'shielded' });
		return;
	}
	run.events.push({ type: 'crash', boxes: run.boxes });
	run.boxes = run.spare = 0;
	halveCombo(run);
	run.crew = Math.floor(run.crew / 2); // the others have had a fright
	run.crashes += 1;
	run.bumps.push(hazard.kind); // for the last screen: who stopped him
	run.stun = 0.55;
	run.safe = 1.3;
}

/** Out of the way, and worth more than the last. */
function smash(run, hazard) {
	hazard.done = true;
	hazard.smashed = run.time;
	if (hazard.series) hazard.series.broken = true;
	run.smashes += 1;
	run.chain += 1;
	const points = POINTS.smash * run.chain * multiplier(run);
	run.points += points;
	run.events.push({ type: 'smash', points, chain: run.chain, dive: run.diving });
}

/** Every move of a series made, and nothing touched: that pays by its length. */
function finishSeries(run, { ways, broken, stood }) {
	// Who stood in the open lane anyway has made one move less.
	const many = ways.length - stood;
	if (broken || many < 2 || !isAwake(run)) return;
	const points = POINTS.move * many * multiplier(run);
	run.points += points;
	run.events.push({ type: 'moves', points, many });
}

/** What the series before him still asks for: 'jump', 'slide' or 'round', the next one first. Empty if none is near, or something else is nearer. */
export function movesAhead(run) {
	const next = run.things.find((thing) => !thing.done && thing.length !== undefined && (thing.series || bars(thing, run.lane)));
	if (!next?.series || (next.at - run.distance) / run.speed > SERIES_NOTICE) return [];
	const { series, step } = next;
	const free = !next.way && !run.things.some((thing) => thing.series === series && thing.step === step && bars(thing, run.lane));
	return series.ways.slice(step + (free ? 1 : 0));
}

function halveCombo(run) {
	run.combo = Math.floor(Math.min(run.combo, MAX_COMBO) / 2);
}

/** In a turbo: what to steer into. The next hazard he can still smash; of two side by side, the one nearer his lane. */
export function nextToSmash(run) {
	if (run.turbo <= 0) return undefined;
	const far = (thing) => thing.at - run.distance + (thing.wide ? 0 : Math.abs(nearestLane(thing, run.lane) - run.lane) * 2);
	return run.things.filter((thing) => canSmash(run, thing)).sort((a, b) => far(a) - far(b))[0];
}

/** Whether he can be in its lane, and it before him, while the turbo and the minute last. The bounds are those of hitHazard. */
function canSmash(run, thing) {
	const ahead = thing.at - run.distance;
	if (thing.length === undefined || thing.done || ahead <= 0 || ahead > 60) return false;
	const across = thing.wide ? 0 : Math.max(0, besideOf(run, thing) - 1.25) / LANE_SPEED;
	const moving = bars(thing, run.lane) ? 0 : REACT_SECONDS;
	const from = Math.max((ahead - 0.3) / run.speed, across + moving, run.safe);
	const to = Math.min((ahead + (thing.length || 0.3)) / run.speed, run.turbo, RUN_SECONDS - run.time);
	// A jump or a slide already begun may carry him past it.
	const above = (t) => run.y + run.vy * t - (GRAVITY * t * t) / 2 > 0.7;
	if (thing.way === 'jump' && run.y > 0 && above(from) && above(to)) return false;
	if (thing.way === 'slide' && run.slide > to) return false;
	return from < to;
}

/** Leaving a lane just before its hazard arrives is a close call. */
function dare(run, lane, next) {
	if (run.safe > 0 || run.turbo > 0 || run.aloft) return;
	for (const thing of run.things) {
		if (thing.done || thing.length === undefined || thing.wide || (thing.series && thing.way) || !bars(thing, lane) || bars(thing, next) || besideOf(run, thing) > 1.25) continue;
		const left = (thing.at - run.distance) / run.speed;
		if (left > 0 && left < DARE_SECONDS) thing.dared = true;
	}
}

/**
 * The hazard bearing down on him that only a change of lane clears, once it is near: the seconds left, and where to go.
 * lanes: how many he must cross, with their side as sign. The last moment pays, but only one lane can be crossed in it:
 * with two to go, or a jump or slide waiting in the next lane (then), there are no points to wait for, and now, the time to go, comes sooner.
 */
export function dangerAhead(run) {
	if (run.turbo > 0 || run.aloft) return undefined;
	// While nothing can hurt him, he is warned of what comes after that.
	const from = run.distance + Math.max(0, run.safe) * run.speed;
	const next = run.things.find((thing) => !thing.done && thing.length !== undefined && bars(thing, run.lane) && thing.at > from);
	if (!next || next.way) return undefined;
	const left = (next.at - run.distance) / run.speed;
	if (left > DANGER_SECONDS) return undefined;
	// The blue box that starts a turbo stands before it: he may smash this one.
	const catches = (box) => {
		const t = (box.at - run.distance) / run.speed;
		const high = Math.max(0, run.y + run.vy * t - (GRAVITY * t * t) / 2);
		return box.lane === run.lane && t > 0 && box.at < next.at && besideOf(run, box) < 1.15 && Math.abs(box.y - (high + 0.8)) < 1.5;
	};
	if (run.charge === TURBO_CHARGE - 1 && isAwake(run) && run.things.some((thing) => thing.rush && !thing.taken && !thing.done && catches(thing))) return undefined;
	const roads = [-1, 0, 1].filter((lane) => lane !== run.lane).map((lane) => {
		const there = run.things.filter((thing) => !thing.done && thing.length !== undefined && bars(thing, lane) && thing.at + thing.length > run.distance - 0.3);
		// What is past him in time leaves room to slip in behind it, but not yet.
		const past = (thing) => thing.at + thing.length < next.at - run.speed * SLIP_SECONDS;
		const met = there.find((thing) => !past(thing));
		const free = (met?.at ?? Infinity) - next.at;
		return { lanes: lane - run.lane, free, then: free > 0.1 ? undefined : met.way, shut: there.some(past) };
	}).filter(({ lanes, free, then }) => free > 0.1 || (then && Math.abs(lanes) === 1));
	if (!roads.length) return undefined;
	const { lanes, then, shut } = roads.sort((a, b) => !!a.then - !!b.then || a.shut - b.shut || Math.abs(a.lanes) - Math.abs(b.lanes) || b.free - a.free)[0];
	const pays = Math.abs(lanes) === 1 && !then;
	return { thing: next, left, now: !shut && left < (pays ? DARE_SECONDS + REACT_SECONDS / 4 : FAR_DODGE_SECONDS), lanes, then, points: pays ? POINTS.close * multiplier(run) : 0 };
}

function closeCall(run, hazard) {
	const points = POINTS.close * multiplier(run);
	run.points += points;
	run.closeCalls += 1;
	run.events.push({ type: 'close', points, side: Math.sign(hazard.lane * LANE_WIDTH - run.x) || 1 });
}

/** Lays rows of hazards, boxes and windows. One lane, the safe path, is always open; the owls do not care where it is. */
function layStreet(run) {
	while (run.nextRowAt < run.distance + VIEW_AHEAD) {
		const arrival = run.time + (run.nextRowAt - run.distance) / Math.max(20, run.level.speed);
		const level = difficultyAt(arrival);
		const gap = level.speed * level.rowSeconds;
		// The fastest he may come: with a turbo, or after a crash that lets the next district begin first.
		run.pace = difficultyAt(arrival + 1.5).speed * TURBO_SPEED;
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

	if (!isStop && !landing && random() < level.series) {
		const moves = oneOf(level.moves).split(' ');
		const last = at + (moves.length - 1) * SERIES_SECONDS * level.speed;
		if (run.time + (last - run.distance) / level.speed < RUN_SECONDS - CLEAR_SECONDS) {
			laySeries(run, at, gap, level, moves, oneOf);
			return;
		}
	}

	// A tower beside the safe lane falls over the other two, or across the safe one: then jump, or find the lane it leaves.
	if (!isStop && !landing && random() < level.topple) {
		const over = path === 0;
		const [lane, span] = random() < 0.5 ? [over ? oneOf([-1, 1]) : -path, 0] : [0, over ? oneOf([-1, 1]) : -path];
		const tower = Object.assign(addHazard(run, at, lane, 'steamer'), { span });
		if (!over) layRush(run, [{ ...tower, lane: 0 }], level);
		layLine(run, path, at, gap, over);
		return;
	}

	const side = isStop ? (path !== 0 && random() < 0.55 ? path : random() < 0.5 ? -1 : 1) : 0;
	const hazards = [];
	for (const lane of [-1, 0, 1]) {
		if (lane === path || random() > level.crowd) continue;
		const hazard = addHazard(run, at, lane, oneOf(random() < 0.5 && !(isStop && lane === side) ? level.block : random() < 0.5 ? level.leap : level.duck));
		// Some may still change lanes, but never out of the safe one, nor through a neighbour.
		if (SIDLING.includes(hazard.kind)) hazard.from = oneOf([-1, 0, 1].filter((other) => other !== path && Math.abs(other - lane) < 2));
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

/** Several moves in a row. What he must jump or slide under bars all three lanes; the row takes the room of as many. */
function laySeries(run, at, gap, level, moves, oneOf) {
	const series = { ways: moves.map((move) => ({ leap: 'jump', duck: 'slide', block: 'round' })[move]), broken: false, stood: 0 };
	let spot = at;
	moves.forEach((move, step) => {
		let laid;
		if (move === 'block') {
			if (step > 0) run.pathLane = stepAside(run.pathLane, run.random);
			// Nothing long: the next move follows at once.
			const short = level.block.filter((kind) => kind !== 'truck');
			laid = [-1, 0, 1].filter((lane) => lane !== run.pathLane).map((lane) => addHazard(run, spot, lane, oneOf(short)));
		} else {
			const kind = oneOf([...level.wide.filter((name) => HAZARDS[name].way === series.ways[step]), ...level[move]]);
			laid = (HAZARDS[kind].wide ? [0] : [-1, 0, 1]).map((lane) => addHazard(run, spot, lane, kind));
		}
		// Three of a kind are heard as one, from the middle.
		laid.forEach((hazard) => Object.assign(hazard, { series, step, heard: move !== 'block' && hazard.lane !== 0 }));
		laid[0].closes = step === moves.length - 1;
		run.things.push({ kind: 'box', lane: run.pathLane, at: move === 'duck' ? spot + 2 : spot, y: move === 'leap' ? 2.5 : 0.8 });
		if (step < moves.length - 1) spot += SERIES_SECONDS * level.speed;
	});
	run.nextRowAt += gap * (moves.length - 1);
	run.things.push({ kind: 'box', lane: run.pathLane, at: spot + gap * 0.45, y: 0.8 });
}

/** Hungry owls in a row, one tap after the other. */
function layWindows(run, at, gap, side, { owls }) {
	const many = owls - (run.random() < 0.4 ? 1 : 0);
	for (let i = 0; i < many; i++) run.things.push({ kind: 'window', number: run.windows++, side, lane: side * 1.85, at: besideLamp(run.start + at + gap * (0.42 + 0.38 * i), side) - run.start, last: i === many - 1 });
}

/** A line of boxes leads out of the row along the lane that was safe. */
function layLine(run, path, at, gap, over) {
	if (over) run.things.push({ kind: 'box', lane: path, at, y: 2.5 });
	const line = run.random() < 0.6 ? 2 : 1;
	// Now and then a power in their place, where nothing hides it, but never while an owl waits.
	const arrival = run.time + (at - run.distance) / run.level.speed;
	if (run.rows % 3 && arrival > run.nextPower && arrival < POWER_ROWS.last) {
		run.nextPower = arrival + POWER_ROWS.every;
		run.things.push({ ...newPower(run), lane: path, at: at + gap * 0.5, y: 1.1 });
		return;
	}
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
	// pace: what its fall or crawl is timed by. Fixed here, so that no change of his speed makes it jump.
	const hazard = { kind, lane, at, length: 0, pace: run.pace, ...HAZARDS[kind] };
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

/** Any three houses in a row, with those across the street, are all six shops. After that they change sides. */
export function shopAt(plot, side) {
	const step = ((plot % 6) + 6) % 6;
	return [4, 2, 0, 5, 3, 1][(step % 3) * 2 + (side > 0 === step > 2 ? 0 : 1)];
}

/** The nearest place on the kerb with no street lamp in the way. */
export function besideLamp(at, side) {
	const plot = Math.floor(at / PLOT);
	const lamp = LAMPS[shopAt(plot, side)];
	const post = plot * PLOT + (side > 0 ? lamp : PLOT - lamp);
	return Math.abs(at - post) < 1.3 ? post + (at < post ? -1.3 : 1.3) : at;
}
