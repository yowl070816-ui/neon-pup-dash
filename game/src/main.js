// Neon Pup Dash: title -> 60-second run -> game over -> restart. Joins the parts:
// dodgeThrowSmash.js has the rules, stage.js draws the 3D street, titleHudGameOver.js the words and numbers over it.
import { AIM, LANE_WIDTH, MAX_COMBO, bars, besideLamp, dangerAhead, hash, nearestLane, nextToSmash, scoreOf, shopAt, startRun, steer, stepRun } from './dodgeThrowSmash.js';
import { RUN_SECONDS, difficultyAt } from './risingDifficulty.js';
import { SCORE_SETTLED, drawBanner, drawDanger, drawGameOverScreen, drawGameplayHud, drawLoadingScreen, drawSoundHint, drawTitleScreen } from './titleHudGameOver.js';
import { createStage } from './stage.js';
import { listenForMoves } from './input.js';
import { createCamera } from './camera.js';
import { KERB, STALLS, flightAt } from './street.js';
import { boardColor, boardReacts, lightBoard } from './board.js';
import { drawComet, igniteTurbo, smashHazard } from './turbo.js';
import { AIM_FRAME, STREAK, add, addThrowArc, burst, celebrateStall, createSparks, drawWords, liftOff, looseBoxes, say, spill, stepSparks, strikeGround } from './sparks.js';
import { loadLetters } from './neonText.js';
import { createSound } from './sound.js';
import { BOARD, DANGER, DOOR, RUSH, SNACK, linear, lookOf, scaled } from './palette.js';
import { turnAbout, turnTimes } from './gl.js';
import { keep, recall } from './memory.js';

const GATES_AT = [15, 30, 45, 50, 60];
const STEP = 1 / 120;
const COUNTDOWN = 1.1;
const GATE_AHEAD = [4, 4, 4, 4, 2.6];
const FINISH = 5;
const HOVER = 0.36;
const SIZES = [1, 0.8, 0.62, 0.48, 0.36];
const [GOLD, MINT, RED, BLUE, PALE] = ['#ffd84a', '#5dffb0', '#ff4d6a', '#6ab8ff', '#ffb0bd'];

const CALM = { scorePop: 0, comboPop: 0, shake: 0, flash: 0, boost: 0, lean: 0, fade: 1, turbo: 0 };

const canvas = document.getElementById('game');
const hud = document.getElementById('hud');
const ctx = hud.getContext('2d');
const sound = createSound();
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const camera = createCamera();

const game = {
	screen: 'loading', loaded: 0, clock: 0, run: null, view: null, sparks: createSparks(), hits: new Map(), gates: [],
	countdown: 0, banner: null, endedFor: 0, result: null, best: Math.max(0, Number(recall('best')) || 0),
	feel: { ...CALM },
	chase: 0, distance: 120, pupX: 0, landed: false, dazed: false, fled: false, leftover: 0, freeze: 0, hidden: false, paused: false, toast: null, quality: 1, unfit: false, gaps: { count: 0, sum: 0, first: 0, slow: 0, smooth: 0, wait: 8, grew: false, settled: false },
};
let stage = null;

function startGame(seed = Math.floor(Math.random() * 1e9)) {
	game.fled = game.screen === 'title';
	game.run = startRun(seed, game.distance); // from where he is: no house may jump
	game.sparks = createSparks();
	game.hits = new Map();
	game.gates = [gateAt(game.distance + 24, 0)];
	game.screen = 'playing';
	game.countdown = COUNTDOWN;
	game.leftover = game.freeze = 0;
	game.banner = { text: 'READY?', small: 'FEED THE OWLS. MIND THE RED LIGHTS.', color: '#37e6ff', age: 0, life: 0.85 };
	Object.assign(game.feel, CALM);
	sound.play('count');
}

function raiseGates(run, was) {
	GATES_AT.forEach((change, i) => {
		const from = change - GATE_AHEAD[i];
		if (was < from && run.time >= from) game.gates.push(gateAt(run.start + run.distance + run.speed * GATE_AHEAD[i], i + 1));
	});
	// However fast he was: he goes through the last gate as the minute ends.
	const last = game.gates.at(-1);
	if (last.name === FINISH) last.at = run.start + run.distance + (RUN_SECONDS - run.time) * run.level.speed - 1;
}

function gateAt(near, name) {
	const at = Math.round(near / 10) * 10; // between two houses
	const look = lookOf(Math.min(name, 3), 1);
	return name > 3 ? { at, name, color: SNACK, trim: linear('#fff0b0') } : { at, name, color: look.edges[0], trim: look.edges[1] };
}

function finishGame() {
	const score = scoreOf(game.run);
	const isBest = score > game.best;
	if (isBest) keep('best', String((game.best = score)));
	game.result = { score, best: game.best, isBest };
	game.screen = 'gameOver';
	game.distance = game.run.start + game.run.distance;
	game.endedFor = 0;
	game.banner = null;
	game.feel.flash = 0.6;
}

function pressStart() {
	sound.wake();
	if (game.screen === 'title' || (game.screen === 'gameOver' && game.endedFor > SCORE_SETTLED)) {
		startGame();
		return true;
	}
	return game.screen !== 'playing';
}

listenForMoves(hud, {
	onStart: pressStart,
	onMove: (move) => {
		sound.wake();
		if (game.screen === 'playing' && game.countdown < 0.35) steer(game.run, move);
	},
	onMute: () => (game.toast = { text: sound.toggleMute() ? 'SOUND OFF' : 'SOUND ON', left: 1.4 }),
});

function update(dt) {
	game.clock += dt;
	const { feel, run } = game;
	for (const name of ['scorePop', 'comboPop', 'shake', 'flash']) feel[name] = Math.max(0, feel[name] - dt * 3.2);
	feel.boost *= Math.exp(-dt * 2.6);
	feel.turbo += ((game.screen === 'playing' && run.turbo > 0 ? 1 : 0) - feel.turbo) * Math.min(1, dt * 9);
	feel.fade = Math.min(1, feel.fade + dt / 0.9);
	game.landed = false;
	if (game.toast && (game.toast.left -= dt) <= 0) game.toast = null;
	if (game.banner && (game.banner.age += dt) >= game.banner.life) game.banner = null;

	const before = distanceNow();
	if (game.screen !== 'playing') {
		// On the title he flees toward us, so the street runs away from us.
		game.distance += dt * (game.screen === 'title' && !calm ? -9 : 1.1);
		game.chase = Math.max(0, game.chase - dt / 0.9);
		game.pupX *= 1 - Math.min(1, dt * 6);
		feel.lean *= Math.exp(-dt * 8);
		if (game.screen === 'gameOver') {
			const was = game.endedFor;
			game.endedFor += dt;
			if (was < 1.25 && game.endedFor >= 1.25) sound.play('stamp');
			if (was < 1.15 && game.endedFor >= 1.15 && game.result.isBest) {
				sound.play('best');
				for (const side of [-1, 1]) burst(game.sparks, [side * 1.6, 0.4, 2.2], 40, side < 0 ? SNACK : DOOR, 5);
			}
		}
	} else {
		game.chase = Math.min(1, game.chase + dt / 1.15);
		if (game.countdown > 0) {
			game.countdown -= dt;
			if (game.countdown <= 0) {
				game.banner = { text: 'GO!', color: MINT, age: 0, life: 0.6 };
				sound.play('go');
			}
		} else {
			const held = Math.min(dt, game.freeze);
			game.freeze -= held;
			game.leftover += dt - held;
			while (game.leftover >= STEP && !run.over) {
				game.leftover -= STEP;
				const was = run.time;
				stepRun(run, STEP);
				raiseGates(run, was);
				if (GATES_AT.some((at) => was < at - 1.2 && run.time >= at - 1.2)) sound.play('rise');
				if (run.level.sprint && Math.floor(run.time) !== Math.floor(was)) sound.play('tick');
				knockAway(run);
				react(run);
			}
			const target = Math.max(-1, Math.min(1, (run.lane * LANE_WIDTH - run.x) / 1.4));
			feel.lean += (target - feel.lean) * Math.min(1, dt * 16);
		}
		game.pupX = run.x;
	}
	stepSparks(game.sparks, dt, Math.max(0, distanceNow() - before));
}

/** Where he is among the houses. Hazards, windows and boxes count from the start of the run instead. */
const distanceNow = () => (game.screen === 'playing' ? game.run.start + game.run.distance : game.distance);

function react(run) {
	const { feel, sparks } = game;
	const chest = [run.x, 0.2, run.y + 1.4];
	const over = [run.x, 0, run.y + 2.5];
	for (const event of run.events) {
		sound.play(event.type, event);
		stage?.move.react(event);
		feel.boost = Math.max(feel.boost, boardReacts(sparks, event, run, game.clock));
		if (event.type === 'catch') {
			const color = event.rush ? RUSH : SNACK;
			burst(sparks, [run.x, 1.2, run.y + 1], event.rush ? 24 : 9, color, event.rush ? 5.2 : 3.1, { ahead: 6 });
			if (event.rush) say(sparks, over, `RUSH! +${event.points}`, BLUE, 40);
			else if (event.spare > 0) say(sparks, over, `FULL BAG +${event.points}`, GOLD, 24, 0.5);
			feel.scorePop = event.rush ? 1 : 0.6;
		} else if (event.type === 'deliver') {
			const at = [event.side * KERB, event.at - run.distance, 1.72];
			const stall = STALLS[(event.number ?? 0) % STALLS.length];
			sound.play('stall', { stall, side: event.side, perfect: event.perfect });
			// Snapshot the completed parabolic throw ribbon so the connection from paw to window stays clear as it lands.
			const from = stage ? hand(event.side) : [run.x + event.side * 0.35, 0.2, run.y + 1.2];
			const to = [event.side * (KERB - 0.1), event.at - run.distance, 0.95]; // under the box, so that it and her face stay clear
			addThrowArc(sparks, Array.from({ length: 10 }, (_, i) => {
				const t = i / 9;
				return [0, 1, 2].map((k) => from[k] + (to[k] - from[k]) * t + (k === 2 ? 2.4 * t * (1 - t) : 0));
			}), event.perfect);
			burst(sparks, [at[0] - event.side * 0.35, at[1] - 0.3, 0.95], event.perfect ? 16 : 9, DOOR, event.perfect ? 4.4 : 3.4, { bit: { curb: event.side } });
			celebrateStall(sparks, stall, at, event.side, DOOR, event.perfect);
			// Off the beat he reads which way to correct the next one.
			const how = event.perfect ? 'PERFECT! ' : event.off === null ? '' : event.off > 0 ? 'EARLY ' : 'LATE ';
			say(sparks, over, `${how}+${event.points}`, MINT, event.perfect ? 48 : 40, 0.75);
			feel.scorePop = feel.comboPop = 1;
		} else if (event.type === 'crash') {
			game.dazed = true;
			burst(sparks, chest, 40, DANGER, 7);
			burst(sparks, chest, 14, [1, 0.9, 0.7], 6);
			for (let i = 0; i < 10; i++) {
				const turn = (i / 10) * Math.PI * 2;
				add(sparks, {
					x: chest[0], y: chest[1], z: chest[2] * 0.65,
					vx: Math.cos(turn) * 7, vy: Math.sin(turn) * 4 - 2, vz: 1.5 + Math.random() * 2.5,
					color: DANGER, kind: STREAK, size: 0.055, streak: 0.065, drag: 4.5, life: 0.28, power: 4.5,
				});
			}
			spill(sparks, stage?.move.bag.slot(4) ?? chest, event.boxes);
			say(sparks, over, event.boxes ? 'SPILLED!' : 'OUCH!', RED, 46, 0.95);
			feel.shake = feel.flash = 1;
			game.freeze = calm ? 0 : 0.07;
		} else if (event.type === 'turbo') {
			igniteTurbo(sparks, run);
			game.banner = { text: 'TURBO!', color: BLUE, age: 0, life: 1 };
			feel.boost = 1;
			sparks.words = [];
		} else if (event.type === 'smash') {
			smashHazard(sparks, run, event);
			feel.shake = Math.max(feel.shake, 0.6);
			feel.scorePop = 1;
			game.freeze = calm ? 0 : 0.035;
		} else if (event.type === 'short') {
			const at = [event.side * 4.5, event.at - run.distance, 0.4];
			spill(sparks, at, 1);
			burst(sparks, at, 14, SNACK, 3);
			say(sparks, over, 'TOO SOON!', PALE, 32, 0.8);
		} else if (event.type === 'missed') say(sparks, over, 'HUNGRY OWL! COMBO -1', PALE, 26, 0.8);
		else if (event.type === 'empty') say(sparks, over, 'BAG IS EMPTY!', PALE, 32, 0.8);
		else if (event.type === 'close') say(sparks, [run.x, 0, run.y + 2.1], `CLOSE! +${event.points}`, '#ffffff', 34);
		else if (event.type === 'moves') {
			say(sparks, over, `${event.many > 2 ? 'TRIPLE' : 'DOUBLE'} MOVE! +${event.points}`, GOLD, event.many > 2 ? 44 : 38, 0.8);
			burst(sparks, [run.x, 0.4, 1.2], 14 * event.many, SNACK, 5, { ahead: 6 });
			feel.scorePop = 1;
		} else if (event.type === 'land') game.landed = true;
		else if (event.type === 'lift') {
			game.dazed = false;
			liftOff(sparks, run);
			game.banner = { text: 'OWL LIFT!', color: MINT, age: 0, life: 0.8 };
			sparks.words = [];
		} else if (event.type === 'strike') {
			strikeGround(sparks, run, event.many);
			feel.shake = 1;
			game.freeze = calm ? 0 : 0.06;
		}
		else if (event.type === 'district') {
			feel.fade = 0;
			game.banner = { text: 'SPEED UP!', color: run.level.district.glow, age: 0, life: 1, share: 0.66 };
		} else if (event.type === 'sprint') {
			game.banner = { text: 'DOUBLE POINTS!', color: GOLD, age: 0, life: 0.9, share: 0.8 };
			feel.fade = 0;
			feel.flash = 0.5;
		} else if (event.type === 'over') finishGame();
	}
	run.events.length = 0;
}

function knockAway(run) {
	for (const thing of run.things) {
		if (thing.smashed && !game.hits.has(thing)) game.hits.set(thing, { time: game.clock, ahead: thing.at - run.distance, side: thing.lane > 0 || (thing.lane === 0 && run.x < 0) ? 1 : -1 });
	}
}

function render(dt) {
	const { run, feel, clock, view, screen } = game;
	if (screen === 'loading') {
		ctx.setTransform(view.scale, 0, 0, view.scale, 0, 0);
		drawLoadingScreen(ctx, view, game.loaded, clock);
		return;
	}
	const playing = screen === 'playing';
	const riding = playing && game.countdown <= 0;
	const level = playing || screen === 'gameOver' ? run.level : difficultyAt(0);
	const distance = distanceNow();
	const pace = paceNow() + feel.turbo * 0.45;
	const bend = calm ? [0, 0] : [Math.sin(distance * 0.0062) * 0.00115 * game.chase, -0.00042 + Math.sin(distance * 0.0041 + 1) * 0.00022];
	const height = playing ? run.y : 0;
	const spin = Math.PI * (1 - smooth(game.chase));
	const lift = HOVER + (1 - game.chase) * 0.08 + height + Math.sin(clock * 3) * 0.018;
	const turn = turnTimes(turnAbout([0, 0, 1], spin + -0.2 * (1 - game.chase) - feel.lean * 0.16), turnAbout([0, 1, 0], feel.lean * 0.17 + (1 - game.chase) * 0.12));
	const eye = camera.step(dt, {
		pupX: game.pupX, pupZ: height, lean: feel.lean, pace, chase: game.chase, shake: feel.shake, time: clock, aspect: canvas.width / canvas.height, calm, landed: game.landed, screen, aloft: playing && run.aloft && !run.diving, diving: playing && run.diving,
	});
	const light = level.index + (level.sprint && playing ? 1 : 0);
	const look = lookOf(light, feel.fade);
	const over = screen === 'gameOver';
	const proud = over && game.result.score >= 35000;
	const pup = {
		x: game.pupX, z: lift, turn, speed: riding ? run.speed : screen === 'title' ? 14 : 2.5, pace, hot: riding && run.combo >= MAX_COMBO, clear: riding && roadIsClear(run),
		loop: over ? (proud ? 'cheer' : 'sorry') : playing ? 'ride' : 'title',
		aloft: riding && run.aloft, diving: riding && run.diving, lift: riding ? run.lift : 0,
	};
	stage.move.step(dt, pup);
	const fleeing = screen === 'title' || (playing && game.fled && game.chase < 1);
	fillSprites(look, pace, distance, playing, fleeing);
	// In its last second the light stutters.
	if (feel.turbo > 0.02) drawComet(stage.sprites, game.pupX, height, feel.turbo * (run.turbo < 1 && Math.sin(clock * 40) > 0 ? 0.35 : 1), clock);
	lightBoard(game.sparks, stage.sprites, stage.move.board, { run, riding, pace, lean: feel.lean, boost: feel.boost, time: clock, dt, calm });
	const [fx, fy] = camera.project([0, 70, 1.4], bend);
	stage.draw({
		view: eye, bend, run, time: clock, dt, distance, index: light, fade: feel.fade, sprint: playing && level.sprint, playing,
		width: canvas.width, height: canvas.height, quality: game.quality, hits: game.hits, gates: screen === 'title' ? [] : game.gates,
			finishAt: game.gates.find(({ name }) => name === FINISH)?.at,
		crew: playing ? { crew: run.crew, at: [game.pupX, 0, lift], aloft: run.aloft, diving: run.diving, lift: run.lift } : null,
		pup, boardColor: boardColor(riding ? run : null, clock), turbo: feel.turbo,
		// Red when hit; then a cold shimmer as long as nothing can hurt him.
		pupFlash: !playing ? 0 : run.stun > 0.35 ? (run.stun - 0.35) * 3 : run.safe > 0 && game.dazed && Math.sin(clock * 18) > 0 ? -0.45 : 0, // pale now and then while he gets over a crash
		wind: [0, -0.25 - pace * 0.9, 0], shells: Math.round((game.chase < 0.5 ? 22 : 12) * (game.quality < 0.7 ? 0.5 : 1)),
		boxes: playing ? run.boxes : over && !proud ? 0 : 5, looseBoxes: over ? partyBoxes(proud) : screen === 'title' ? [thrownBox()] : looseBoxes(game.sparks), chaser: fleeing ? [smooth(game.chase), calm] : null, guests: over ? [game.endedFor, proud, view.wide] : null,
		keyLight: 1.3 - game.chase * 0.2, moon: game.chase > 0.5 ? [0.0, 1, 0.155] : [0.155, 1, 0.255], moonSize: game.chase > 0.5 ? 0.15 : 0.2, rain: !calm,
		hand, focus: [fx, 1 - fy], rush: calm ? 0 : pace, bright: playing ? 0.95 : 1.06, dusk: (over ? 0.64 : 0.55) * (1 - smooth(game.chase)) + 0.24 * smooth(game.chase),
		flash: scaled(over ? [1, 0.9, 1] : [1, 0.16, 0.26], feel.flash * 0.2),
	});

	ctx.setTransform(view.scale, 0, 0, view.scale, 0, 0);
	ctx.clearRect(0, 0, view.w, view.h);
	if (screen === 'title') drawTitleScreen(ctx, view, clock, game.best);
	else if (playing) {
		drawWords(ctx, game.sparks, (at) => {
			const [x, y] = camera.project(view.wide ? [game.pupX + 2.5, 0, at[2] - 1.75] : [game.pupX, -2, at[2] - 2.9], bend);
			// On a wide screen at the edge he is farther from, clear of him and his lane.
			const across = view.wide ? (game.pupX > 1.2 ? 0 : view.w) : x * view.w;
			return [across, Math.max(view.wide ? 330 : 150, Math.min(view.h - 210, y * view.h))];
		}, view.wide ? 1 : 0.68, view.w, !!dangerAhead(run)?.now);
		const warned = drawDanger(ctx, view, run, (at) => camera.project(at, bend).map((v, i) => v * [view.w, view.h][i]), !!game.banner);
		if (game.banner && !warned) drawBanner(ctx, view, game.banner);
		drawGameplayHud(ctx, view, run, feel, warned || !!game.banner);
	} else drawGameOverScreen(ctx, view, run, game.result, game.endedFor, clock);
	if (screen !== 'playing' || game.toast) drawSoundHint(ctx, view, sound.isMuted(), game.toast);
}

const paceNow = () => (game.screen === 'playing' && game.countdown <= 0 ? Math.max(0, Math.min(1, (game.run.speed - 21) / 26)) : 0);

const wrap = (at, size) => ((at % size) + size) % size;
const smooth = (t) => t * t * (3 - 2 * t);

const roadIsClear = (run) => !run.things.some((thing) => {
	const ahead = thing.at - run.distance;
	return thing.length !== undefined && bars(thing, run.lane) && ahead > -1 && ahead < run.speed * 1.1;
});

function fillSprites(look, pace, distance, playing, fleeing) {
	const { sprites } = stage;
	sprites.clear();
	for (const bit of game.sparks.bits) {
		const left = 1 - bit.age / bit.life;
		// An owl is fed when its stall is almost beside him: its pieces may pass him, but are gone before they reach the camera.
		const near = bit.curb ? Math.max(0, Math.min(1, (bit.y + 2) / 1.6)) : 1;
		if (near <= 0.01) continue;
		if (bit.kind === AIM_FRAME) {
			sprites.loose([bit.x, bit.y, bit.z, bit.size], [bit.turn, 1.07, 0, AIM_FRAME], bit.color, bit.power * left * near);
			continue;
		}
		sprites.loose([bit.x, bit.y, bit.z, bit.size], [bit.vx * bit.streak, bit.vy * bit.streak, bit.vz * bit.streak, bit.kind], bit.color, bit.power * left * near);
	}
	for (const thing of playing ? game.run.things : []) {
		const y = thing.at - game.run.distance;
		if (thing.kind === 'window' && !thing.done) aimAt(sprites, thing, y);
		if (thing.kind === 'truck' && !thing.done && y > 3 && y < 38) snort(sprites, thing, y);
		if (thing.length !== undefined && !thing.wide && !thing.done && y > 4 && y < 60) paintSign(sprites, thing, y - 3.4);
		if (!thing.rush || thing.taken) continue;
		const strong = Math.min(1, Math.max(0, (y - 1) / 14)) * (0.8 + 0.2 * Math.sin(game.clock * 9));
		sprites.loose([thing.lane * LANE_WIDTH, y, 0.2, 0.3], [0, 0, 7, STREAK], RUSH, strong * 2.6);
		sprites.loose([thing.lane * LANE_WIDTH, y, 0.2, 0.08], [0, 0, 7, STREAK], [0.7, 0.9, 1], strong * 1.6);
	}
	const prey = playing && nextToSmash(game.run);
	if (prey) {
		const y = prey.at - game.run.distance;
		const pulse = 0.5 + 0.5 * Math.sin(game.clock * 14);
		const x = nearestLane(prey, game.run.lane) * LANE_WIDTH;
		const fade = Math.min(1, (60 - y) / 12) * Math.min(1, Math.max(0, (y - 1.5) / 3));
		// Chamfered blue strike brackets around the target plus a hovering downward chevron above it.
		sprites.loose([x, y - 0.5, 1.15, 1.32 + pulse * 0.1], [0, 0.88, 0, 16], RUSH, fade * 3.0);
		sprites.loose([x, y - 0.5, 1.15, 1.18 + pulse * 0.06], [0, 0.88, 0, 16], [0.82, 0.95, 1], fade * 1.4);
		sprites.loose([x, y - 0.5, 2.55 - pulse * 0.22, 0.56], [0, 0.9, 1, 16], [0.85, 0.96, 1], fade * 2.8);
	}
	// Mint-white parabolic throw ribbon from paw to window: bright at the box head, finely tapered at the hand.
	const drawRibbon = (points, fade, boost = 1) => {
		for (let i = 1; i < points.length; i++) {
			const [a, b] = [points[i - 1], points[i]];
			const share = i / (points.length - 1);
			const reach = [b[0] - a[0], b[1] - a[1], b[2] - a[2], STREAK];
			sprites.loose([...a, 0.035 + share * 0.17], reach, DOOR, (0.8 + share * 2.6) * fade * boost);
			sprites.loose([...a, 0.016 + share * 0.075], reach, [1, 1, 1], (1.0 + share * 3.4) * fade * boost);
		}
	};
	for (const flight of playing ? game.run.flights : []) {
		const paw = hand(flight.side);
		const span = Math.max(0.04, flight.age);
		const points = Array.from({ length: 10 }, (_, i) => flightAt(flight, game.run, paw, span * (1 - i / 9)));
		drawRibbon(points, 1, flight.perfect ? 1.15 : 1);
	}
	for (const arc of playing ? game.sparks.arcs : []) {
		const progress = arc.age / arc.life;
		// Wipe the ribbon tail forward into the window as it fades out over ~0.24s.
		const start = Math.floor(progress * (arc.points.length - 2));
		drawRibbon(arc.points.slice(start), (1 - progress) ** 1.3, arc.perfect ? 1.15 : 1);
	}
	if (calm) return;
	if (playing && pace > 0.05) {
		for (let i = 0; i < 46; i++) {
			const side = i & 1 ? 1 : -1;
			const y = wrap(hash(i, 1) * 70 - distance * (1.05 + hash(i, 2) * 0.4), 70) - 5;
			sprites.loose([side * (3.9 + hash(i, 3) * 2.2), y, 0.3 + hash(i, 4) * 4.6, 0.012], [0, 1.2 + pace * 4, 0, STREAK], i % 3 ? [0.8, 0.9, 1] : look.edges[side > 0 ? 1 : 0], pace * 0.9);
		}
	}
	if (fleeing) {
		drawFlight(sprites);
		drawSweat(sprites);
		const thrown = thrownBox().at;
		for (let i = 0; i < 9; i++) {
			const point = (t) => stage.move.hand(-1).map((v, k) => v + (thrown[k] + (k > 1 ? 0.3 : 0) - v) * t + (k > 1 ? 0.5 * t * (1 - t) : 0));
			const [a, b] = [point(i / 9), point((i + 1) / 9)];
			sprites.loose([...b, 0.02 + i * 0.008], [...a.map((v, k) => v - b[k]), STREAK], SNACK, (0.4 + i * 0.16) * (1 - Math.min(1, game.chase * 4)));
		}
	} else if (!playing) {
		drawArrival(sprites);
		if (game.screen === 'gameOver' && game.result.score < 35000) drawDizzyStars(sprites);
	}
	const slant = playing ? game.run.speed * 0.012 : 0.02;
	drawStreetAir(sprites, look, distance);
	for (let i = 0; i < 170; i++) {
		const fall = wrap(hash(i, 7) * 9 - game.clock * (9 + hash(i, 8) * 3), 9);
		const y = wrap(hash(i, 9) * 26 - distance, 26) - 3;
		const wind = Math.sin(game.clock * 0.65 + y * 0.18) * 0.45;
		const rx = (hash(i, 10) - 0.5) * 13 + wind * (1 - fall / 9);
		// Rain passing near the sidewalk neon signs picks up their colour gently without cluttering the lanes.
		const neonHit = Math.max(0, Math.min(1, (Math.abs(rx) - 3.2) / 2.2));
		const tint = look.signs[i & 3];
		const col = [0.6 + (tint[0] - 0.6) * neonHit * 0.65, 0.72 + (tint[1] - 0.72) * neonHit * 0.65, 1 + (tint[2] - 1) * neonHit * 0.65];
		sprites.loose([rx, y, fall, 0.006], [wind * 0.14, slant, 0.34, STREAK], col, 0.16 + neonHit * 0.22);
	}
}

const STEAM = 17;
const CONE = 18;
const KITCHENS = [0, 4];
/** Two jets of breath out of the bull's nostrils, every other second. */
function snort(sprites, thing, y) {
	const beat = wrap(game.clock * 0.55 + thing.at * 0.31, 1);
	for (let i = 0; i < 3; i++) {
		const life = beat * 2.2 - i * 0.16;
		if (life <= 0 || life >= 1) continue;
		const power = Math.sin(life * Math.PI) * 0.55 * Math.min(1, (38 - y) / 10) * Math.min(1, (y - 3) / 3);
		for (const s of [-1, 1]) {
			sprites.loose([thing.lane * LANE_WIDTH + s * (0.14 + life * 0.62), y - 0.30 - life * 0.55, 1.70 - life * 0.42 + life * life * 0.40, 0.16 + life * 0.50], [0, 0, i * 0.37 + thing.at, STEAM], [1, 0.86, 0.90], power);
		}
	}
}

/** Soft neon-tinted steam, sidewalk lamp/sign light cones and distant layered mist bands, kept clear of driving lanes. */
function drawStreetAir(sprites, look, distance) {
	const t = game.clock;
	const emit = (x, y, z, size, phase, tint, power) => {
		const fade = Math.min(1, Math.max(0, (y - 2.5) / 5.5)) * Math.min(1, Math.max(0, (36 - y) / 10));
		if (fade > 0.01) sprites.loose([x, y, z, size], [0, 0, phase, STEAM], tint, power * fade);
	};
	for (const side of [-1, 1]) {
		const edge = look.edges[side > 0 ? 1 : 0];
		const coolTint = [edge[0] * 0.55 + 0.40, edge[1] * 0.55 + 0.42, edge[2] * 0.55 + 0.46];
		// Storm-drain steam aligned with the 14 m staggered gutter grates, drifting outward onto the sidewalk.
		const drainBase = Math.floor((distance + (side < 0 ? 3.5 : 10.5)) / 14) * 14;
		for (let k = 0; k < 3; k++) {
			const wy = drainBase + k * 14 - (side < 0 ? 3.5 : 10.5) + 7;
			const id = Math.round(wy);
			if (hash(id, side + 31) < 0.52) continue;
			const y = wy - distance;
			for (let p = 0; p < 2; p++) {
				const life = wrap(t * 0.26 + hash(id, 40 + p), 1);
				const sway = Math.sin(t * 0.7 + id + p * 2.1) * 0.18;
				emit(side * (4.05 + life * 0.45) + sway, y, 0.20 + life * 1.15, 0.48 + life * 0.65, hash(id, 50 + p), coolTint, Math.sin(life * Math.PI) * 0.30);
			}
		}
		// Sidewalk manhole steam aligned with the 21 m sidewalk covers.
		const lidBase = Math.floor((distance + (side < 0 ? 0 : 10.5)) / 21) * 21;
		for (let k = 0; k < 2; k++) {
			const wy = lidBase + k * 21 - (side < 0 ? 0 : 10.5) + 10.5;
			const id = Math.round(wy);
			if (hash(id, side + 61) < 0.45) continue;
			const y = wy - distance;
			for (let p = 0; p < 2; p++) {
				const life = wrap(t * 0.24 + hash(id, 70 + p), 1);
				emit(side * (5.15 + life * 0.22), y + Math.sin(t * 0.5 + id) * 0.2, 0.22 + life * 1.45, 0.58 + life * 0.85, hash(id, 80 + p), coolTint, Math.sin(life * Math.PI) * 0.34);
			}
		}
		// Steam from the noodle bar and the dumpling house, plus faint volumetric cones under street lamps and signs.
		const shopBase = Math.floor(distance / 10) * 10;
		for (let k = 0; k < 4; k++) {
			const wy = shopBase + k * 10 + 5;
			const plot = Math.floor(wy / 10);
			const id = Math.round(wy);
			const y = wy - distance;
			const sign = look.signs[Math.abs(id) & 3];
			if (KITCHENS.includes(shopAt(plot, side))) {
				const warmTint = [0.78 + sign[0] * 0.22, 0.60 + sign[1] * 0.22, 0.42 + sign[2] * 0.22];
				const life = wrap(t * 0.30 + hash(id, 99), 1);
				emit(side * (5.45 - life * 0.35), y, 1.85 + life * 1.25, 0.55 + life * 0.85, hash(id, 107), warmTint, Math.sin(life * Math.PI) * 0.28);
			}
			// Faint volumetric light cone under every second street lamp and selected big storefront signs, strictly over the sidewalk.
			if ((plot + (side > 0 ? 1 : 0)) % 2 === 0) {
				const lampY = besideLamp(plot * 10, side) - distance;
				const fade = Math.min(1, Math.max(0, (lampY - 5) / 6)) * Math.min(1, Math.max(0, (44 - lampY) / 10));
				if (fade > 0.01) {
					const lampTint = [edge[0] * 0.35 + 0.65, edge[1] * 0.35 + 0.62, edge[2] * 0.35 + 0.56];
					sprites.loose([side * 4.28, lampY, 2.55, 1.65], [0, 0, 0, CONE], lampTint, 0.16 * fade);
				}
			} else if (hash(plot, side + 113) > 0.42) {
				const fade = Math.min(1, Math.max(0, (y - 6) / 6)) * Math.min(1, Math.max(0, (44 - y) / 10));
				if (fade > 0.01) {
					const breath = 0.90 + 0.10 * Math.sin(t * 1.3 + plot);
					sprites.loose([side * 5.25, y, 3.25, 1.95], [0, 0, 0, CONE], sign, 0.14 * breath * fade);
				}
			}
		}
	}
	// Low wind-drifted sidewalk ground mist tinted by district neon, always clear of the three lanes.
	for (let i = 0; i < 14; i++) {
		const side = i & 1 ? 1 : -1;
		const y = wrap(hash(i, 121) * 34 - distance, 34) + 2;
		const drift = Math.sin(t * 0.45 + i * 1.7) * 0.45;
		const sign = look.signs[i & 3];
		const mistTint = [sign[0] * 0.45 + 0.38, sign[1] * 0.45 + 0.40, sign[2] * 0.45 + 0.46];
		emit(side * (4.55 + hash(i, 127) * 1.15) + drift * 0.3, y, 0.42 + hash(i, 131) * 0.35, 1.15 + hash(i, 137) * 0.55, hash(i, 143), mistTint, 0.16);
	}
	// Two slow horizontal mist bands (45-110 m) tucked between roadside buildings and far towers to separate depth layers.
	for (let i = 0; i < 16; i++) {
		const side = i & 1 ? 1 : -1;
		const deep = i >= 8;
		const span = deep ? 35 : 30;
		const start = deep ? 75 : 45;
		const y = wrap(hash(i, 151) * span - distance * (deep ? 0.45 : 0.65), span) + start;
		const fade = Math.min(1, Math.max(0, (y - start) / 7)) * Math.min(1, Math.max(0, (start + span - y) / 9));
		if (fade <= 0.01) continue;
		const drift = Math.sin(t * (deep ? 0.12 : 0.18) + i * 2.1) * (deep ? 2.2 : 1.4);
		const x = side * ((deep ? 11.5 : 7.4) + hash(i, 157) * (deep ? 8.5 : 4.2)) + drift;
		const z = (deep ? 9.5 : 5.5) + hash(i, 163) * (deep ? 9.5 : 6.0);
		const size = (deep ? 9.5 : 6.4) + hash(i, 167) * (deep ? 4.2 : 2.8);
		const base = deep ? look.low : look.haze;
		const edge = look.edges[side > 0 ? 1 : 0];
		const tint = [base[0] * 0.72 + edge[0] * 0.28, base[1] * 0.72 + edge[1] * 0.28, base[2] * 0.72 + edge[2] * 0.28];
		sprites.loose([x, y, z, size], [0, 0, hash(i, 173), STEAM], tint, (deep ? 0.13 : 0.11) * fade);
	}
}

/** The end of a shift: it rains snacks, or they lie all over the road, and one sits upside down on his dizzy head. */
const partyBoxes = (proud) => {
	// Left and right of him, never behind his legs.
	const boxes = Array.from({ length: 26 }, (_, i) => {
		const [side, y] = [hash(i, 31) * 2 - 1, 1.5 + hash(i, 32) * 4.4];
		return {
			at: [y * 0.157 + Math.sign(side) * (0.62 + y * 0.16) + side * 2.9, y, proud ? wrap(hash(i, 33) * 5 - game.clock * 0.9, 5) : 0.12], size: 0.46, heat: 1.3,
			turn: turnTimes(turnAbout([0, 0, 1], i), turnAbout([1, 0, 0], proud ? game.clock * 2 + i : 1.5 + hash(i, 34) * 0.3)),
		};
	});
	if (!proud) {
		const top = stage.move.crown;
		const wobble = Math.sin(game.clock * 2.2) * 0.10;
		// Flipped 180 degrees so its open base sits crookedly atop Wonton's head like a lopsided hat.
		boxes.push({
			at: [top[0] - 0.08 + wobble * 0.22, top[1] - 0.18, top[2] + 0.44],
			size: 0.62,
			heat: 1.6,
			turn: turnTimes(turnAbout([0, 0, 1], 0.35 + wobble), turnAbout([0, 1, 0], Math.PI - 0.42 + wobble)),
		});
	}
	return boxes;
};
/** Business goes on: one box is on its way to the owl. */
const thrownBox = () => ({
	at: [0.96 + Math.sin(game.clock * 1.3) * 0.05, 0.1, 1.60 + Math.sin(game.clock * 2.1) * 0.09], size: 0.48, heat: 1.4,
	turn: turnTimes(turnAbout([0, 0, 1], 0.5 + Math.sin(game.clock) * 0.4), turnAbout([1, 0, 0], 0.5 + Math.sin(game.clock * 1.7) * 0.35)),
});

/** The chase on the title: light torn past them both, and sparks off the road under the truck. */
function drawFlight(sprites) {
	const on = 1 - smooth(game.chase);
	for (let i = 0; i < 60; i++) {
		const side = i & 1 ? 1 : -1;
		const y = 40 - wrap(hash(i, 41) * 44 + game.clock * (16 + hash(i, 42) * 12), 44);
		sprites.loose([side * (1.9 + hash(i, 43) * 2.6), y, 0.15 + hash(i, 44) * 3.6, 0.012], [0, 1.6 + hash(i, 45) * 2, 0, STREAK], i % 3 ? [1, 0.45, 0.6] : BOARD, 1.5 * on);
	}
	for (let i = 0; i < 26; i++) {
		const side = i & 1 ? 1 : -1;
		const t = wrap(game.clock * (1.5 + hash(i, 51)) + hash(i, 52), 1);
		sprites.loose([0.42 + side * (1 + t * (0.5 + hash(i, 53))), 3.4 - t * 1.6, 0.1 + t * (1 - t) * (1.2 + hash(i, 54) * 2.4), 0.022], [side * 0.12, -0.2, 0.15 * (1 - 2 * t), STREAK], [1, 0.7, 0.35], 7 * (1 - t) * on);
	}
}

/** Cold sweat, flying off his head. */
function drawSweat(sprites) {
	const on = 1 - Math.min(1, game.chase * 4);
	for (let i = 0; i < 8; i++) {
		const t = wrap(game.clock * 1.3 + hash(i, 61), 1);
		const way = (i & 1 ? 1 : -1) * (0.55 + hash(i, 62) * 0.5);
		sprites.loose([way * (0.55 + t * 0.55), -0.25, 1.95 + t * (0.9 - t) + hash(i, 63) * 0.25, 0.034 * (1 - t * 0.5)], [way * 0.10, 0, 0.11 * (0.9 - 2 * t), STREAK], [0.45, 0.85, 1], 2.6 * Math.min(1, (1 - t) * 3) * on);
	}
}

/** Orbiting golden stars and a faint dizzy halo circling Wonton's wobbling head after a rough low-score shift. */
function drawDizzyStars(sprites) {
	const on = 1 - smooth(game.chase);
	if (on <= 0.01) return;
	const top = stage.move.crown;
	const cx = top[0];
	const cy = top[1] - 0.14;
	const cz = top[2] + 0.18;
	const r = 0.64;
	for (let i = 0; i < 6; i++) {
		const a = game.clock * 2.1 + (i * Math.PI * 2) / 6;
		const x = cx + Math.cos(a) * r;
		const y = cy + Math.sin(a) * r * 0.68;
		const z = cz + Math.sin(a * 2 + game.clock) * 0.07;
		const tint = i % 2 === 0 ? SNACK : [1, 0.98, 0.88];
		sprites.loose([x, y, z, 0.15 + 0.02 * Math.sin(a + game.clock * 2)], [0, 0, 0, 11], tint, 1.7 * on);
	}
	for (let i = 0; i < 18; i++) {
		const a0 = game.clock * 2.1 + (i * Math.PI * 2) / 18;
		const a1 = a0 + (Math.PI * 2) / 18;
		const p0 = [cx + Math.cos(a0) * r, cy + Math.sin(a0) * r * 0.68, cz];
		const p1 = [cx + Math.cos(a1) * r, cy + Math.sin(a1) * r * 0.68, cz];
		sprites.loose([...p0, 0.022], [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2], STREAK], SNACK, 0.7 * on);
	}
}

/** Behind the last screen: the way he came, still glowing. */
function drawArrival(sprites) {
	const on = 1 - smooth(game.chase);
	for (const [color, high, wide] of [[BOARD, 0.24, 0.62], [linear('#ff3fb4'), 0.44, 0.86], [SNACK, 0.64, 1.1]]) {
		const point = (s) => [-0.8 - Math.sin(s * 3.6) * wide * (1 - s), 0.1 + 42 * s ** 2.2, high + Math.sin(s * 9 + game.clock * 1.4 + wide) * 0.16 * Math.min(1, s * 6)];
		for (let i = 0; i < 40; i++) {
			const [a, b] = [point(i / 40), point((i + 1) / 40)];
			sprites.loose([...a, 0.045 + 0.05 * (i / 40)], [...b.map((v, k) => v - a[k]), STREAK], color, 2.2 * on);
		}
	}
	for (let i = 0; i < 50; i++) sprites.loose([(hash(i, 21) - 0.5) * 7, 0.4 + hash(i, 22) * 6, wrap(hash(i, 23) * 4 + game.clock * 0.3, 4), 0.02 + 0.05 * hash(i, 25) ** 3], [0, 0, 0, 0], i % 3 ? SNACK : BOARD, (4 + 3 * Math.sin(game.clock * 3 + i)) * on);
}

/** On the road before a hazard: over, under or round? */
const SIGNS = { jump: 4, slide: 5, round: 6 };
function paintSign(sprites, { way = 'round', lane, span = lane }, y) {
	// Seen so flat, a far one must be longer to be read. It grows towards him, away from the hazard.
	const far = smooth(Math.max(0, Math.min(1, (y - 9) / 27)));
	const size = 0.8 + 0.2 * far;
	const more = 2.4 * far;
	const middle = y + 1.76 - size * (2.2 + more);
	for (const each of new Set([lane, span])) sprites.loose([each * LANE_WIDTH, middle, 0.03, size], [0, more, 0, SIGNS[way]], game.run.turbo > 0 ? RUSH : DANGER, 4 * Math.min(1, (60 - y) / 20));
}

/** Where a snack leaves him: his paw on that side, or the bag while a turbo has him turned round. */
const hand = (side) => (stage.move.greeting ? stage.move.bag.slot(4) : stage.move.hand(side));

/** Fine chamfered brackets tighten round the stall's window on the three beats. As they lock, the paw on its sign lights up too (street.js). */
function aimAt(sprites, { side }, y) {
	const { run } = game;
	const late = y / run.speed - AIM;
	if (run.boxes === 0 || run.turbo > 0 || late > 1.3) return;
	// Dim sharply right after the perfect window closes so the frame never lingers past the beat.
	const fade = late < -0.075 ? Math.max(0, 1 + (late + 0.075) / 0.1) : Math.min(1, (1.3 - late) * 3);
	if (fade <= 0.01) return;
	const now = Math.abs(late) < 0.075;
	const angle = -side * 0.6;
	const at = [side * KERB, y - 0.2, 1.72];
	const base = 0.80;
	const ratio = 1.07;
	if (now) {
		sprites.loose([...at, base], [angle, ratio, 1, AIM_FRAME], [1, 1, 1], fade * 6);
		sprites.loose([...at, base + 0.17], [angle, ratio, 0, AIM_FRAME], [0.7, 1, 0.9], fade * 5);
	} else {
		sprites.loose([...at, base], [angle, ratio, 0, AIM_FRAME], DOOR, fade * (late > 0 ? 0.95 : 0.35));
		if (late > 0) {
			// Pause gently at beats 1 (0.5s) and 2 (0.25s) so the closing frame syncs with the rhythm cues.
			const phase = late * 4;
			const stepped = Math.floor(phase) + smooth(phase - Math.floor(phase));
			const paced = (phase * 0.62 + stepped * 0.38) / 4;
			const beatPulse = Math.max(0, 1 - Math.abs(late - 0.5) / 0.08, 1 - Math.abs(late - 0.25) / 0.08);
			sprites.loose([...at, base + paced * 1.25], [angle, ratio, 0, AIM_FRAME], [0.78, 1, 0.92], fade * (2.4 + beatPulse * 1.4));
		}
	}
	if (late > -0.075) sprites.loose([side * LANE_WIDTH, late * run.speed, 0.03, 0.95], [0, 0, 0, side < 0 ? 7 : 8], DOOR, fade * 3.4);
}

/** What the screen really shows, in its own pixels. A picture even one pixel off would be blurred all over. */
let pixels = null;

/** Virtual units for words and numbers: 800 high on a wide screen, 520 wide on an upright phone. */
function fitPage() {
	game.unfit = false;
	const sharp = window.devicePixelRatio || 1;
	const about = [window.innerWidth * sharp, window.innerHeight * sharp].map(Math.round);
	const [width, height] = pixels?.every((side, i) => Math.abs(side - about[i]) <= 2) ? pixels : about; // some browsers count wrongly when zoomed
	const phone = Math.min(window.innerWidth, window.innerHeight) < 600;
	const scale = Math.min(1, (phone ? 2560 : 3840) / Math.max(width, height));
	for (const surface of [canvas, hud]) {
		surface.width = Math.max(320, Math.round(width * scale));
		surface.height = Math.max(240, Math.round(height * scale));
	}
	const wide = hud.width >= hud.height * 0.95;
	const unit = wide ? hud.height / 800 : hud.width / 520;
	game.view = { wide, scale: unit, w: hud.width / unit, h: hud.height / unit };
}

function advance(dt) {
	if (game.unfit) fitPage();
	update(dt);
	const music = game.screen === 'playing' ? (game.run.level.sprint ? 4 : game.run.level.index) : 0;
	sound.tickMusic(game.screen === 'playing', music, paceNow(), game.feel.lean, game.run?.turbo > 0);
	render(dt);
}

/**
 * A slower machine gets a smaller 3D picture, not fewer frames. When it runs smoothly again the picture grows back,
 * and each time that fails it waits twice as long. If the smallest is no faster, the screen itself is slow (a phone
 * saving power), and the full picture comes back for good.
 */
function keepPace(gap) {
	const { gaps } = game;
	if (game.screen === 'loading' || gap > 400 || gaps.settled) return;
	gaps.sum += gap;
	gaps.count += 1;
	if (gaps.sum < 500 || gaps.count < 6) return;
	const mean = gaps.sum / gaps.count;
	gaps.sum = gaps.count = 0;
	const at = SIZES.indexOf(game.quality);
	if (mean < 21) {
		gaps.slow = 0;
		gaps.smooth += 1;
		if (at > 0 && gaps.smooth >= gaps.wait) {
			gaps.smooth = 0;
			if (gaps.grew) gaps.wait = Math.max(4, gaps.wait / 4); // the last step held
			gaps.grew = true;
			game.quality = SIZES[at - 1];
		}
		return;
	}
	gaps.smooth = 0;
	gaps.slow += 1;
	if (gaps.slow < 2) return; // one hitch is not a slow machine
	gaps.slow = 0;
	gaps.first ||= mean;
	if (at < SIZES.length - 1) {
		game.quality = SIZES[Math.min(SIZES.length - 1, at + (mean > 34 ? 2 : 1))];
		gaps.wait = Math.min(960, gaps.wait * 2);
		gaps.grew = false;
	} else if (mean > gaps.first * 0.88) {
		gaps.settled = true;
		game.quality = 1;
	}
}
function holdOn() {
	if (game.screen !== 'playing' || game.countdown > 0) return;
	game.countdown = 1.2;
	game.banner = { text: 'READY?', color: '#37e6ff', age: 0, life: 1.1 };
}

try {
	new ResizeObserver(([{ devicePixelContentBoxSize: [box] }]) => {
		pixels = [box.inlineSize, box.blockSize];
		game.unfit = true;
	}).observe(hud, { box: 'device-pixel-content-box' });
} catch {
	window.addEventListener('resize', fitPage); // a browser that cannot tell
}
document.addEventListener('visibilitychange', () => {
	game.hidden = document.hidden;
	if (document.hidden) sound.rest();
	else {
		last = performance.now(); // what happened meanwhile is not made up for
		if (game.screen !== 'title') sound.wake();
		holdOn();
	}
});

fitPage();
let last = performance.now();
let byHand = false;
function frame(now) {
	if (byHand) return;
	const gap = Math.max(0, now - last);
	last = now;
	if (!game.hidden && !game.paused) {
		keepPace(gap);
		// Sixty seconds are sixty seconds on a slow machine too.
		const dt = Math.min(0.25, gap / 1000);
		for (let late = dt - 0.05; late > 0; late -= 0.05) update(Math.min(0.05, late));
		advance(Math.min(0.05, dt));
	}
	requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

const build = () => createStage(canvas, (share) => (game.loaded = share)).then((made) => {
	stage = made;
	stage.move.settle('title');
});

canvas.addEventListener('webglcontextlost', (event) => {
	event.preventDefault();
	game.paused = true;
});
canvas.addEventListener('webglcontextrestored', async () => {
	await build();
	game.paused = false;
	holdOn();
});

const ready = Promise.all([build(), loadLetters()]).then(() => (game.screen = 'title')).catch((error) => {
	document.getElementById('sorry').hidden = false;
	document.getElementById('sorry').textContent = `Neon Pup Dash could not start: ${error.message}`;
	throw error;
});

/** For tools/: the game, stepped by hand. */
globalThis.neonPup = {
	game, steer, startGame, advance, ready,
	stopClock() {
		byHand = true;
	},
};
