// How Wonton moves: clips from Blender are layered, his body follows on springs, ears and tail fly.
import { cross, dot, evened, plus, turnAbout, turnBetween, turnTimes, turned, unit, writeRows } from './gl.js';

const TRICKS = ['grab', 'shuffle', 'spin'];
/** For fun. */
const PLAY = ['push', 'hitch', 'surf'];
const THANKS = ['deliver', 'pump'];
const THROWS = ['throwL', 'throwR'];
/** Showing off: the higher number wins. */
const SHOW = { push: 0.5, surf: 0.5, hitch: 0.5, deliver: 1, pump: 1, whewL: 2, whewR: 2, howl: 3 };
/** The paws that are busy with a strap or the board: his arms swing less. */
const HOLDS = { hitch: 'L', grab: 'R', spin: 'LR' };
const PATIENCE = 0.45;
/** Close calls come in the middle of an act. The sigh waits for its end, and goes on through a turn or a throw: those get his arms, it keeps the rest. */
const SIGHS = ['whewL', 'whewR'];
const SIGH_PATIENCE = 1.1;
/** Seconds his arms take from one act to the next. */
const REACH = 0.18;
/** How closely an arm follows what an act asks of it, per second: at ease, and when a paw has to be there in time. */
const EASY = 11;
const PROMPT = 60;
/** His hips lag behind the board: how much, and how far at most. */
const INERTIA = [0.105, 0, 0.105];
const GIVE = [0.09, 0.05, 0.12];

const ease = (t) => t * t * (3 - 2 * t);
const inverse = ([x, y, z, w]) => [-x, -y, -z, w];
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
/** How thick his tail is, to the bag. */
const TAIL = 0.11;
const steering = (name) => name === 'left' || name === 'right';

/** Which sign of the same rotation is nearer? */
const sameSide = (a, b) => (dot(a, b) + a[3] * b[3] < 0 ? -1 : 1);

export function createPupMoves(skeleton, moves) {
	const { bones, bag } = skeleton;
	const { fps, clips, moving, scaled, loose, swinging, tips, face } = moves.info;
	const { turns, places, scales } = moves.arrays;
	const count = bones.length;
	const named = Object.fromEntries(bones.map((bone, i) => [bone.name, i]));
	const rest = bones.map((bone) => (bone.parent < 0 ? bone.at : plus(bone.at, bones[bone.parent].at, -1)));

	const pose = { q: bones.map(() => [0, 0, 0, 1]), x: bones.map((_, i) => [...rest[i]]), s: bones.map(() => 1) };
	const world = { q: bones.map(() => [0, 0, 0, 1]), x: bones.map(() => [0, 0, 0]) };
	/** Where the clips alone would have him: his feet stay there. */
	const still = { q: [], x: [] };
	const springs = loose.map((pull, bone) => ({ pull, bone, q: null, v: [0, 0, 0, 0] })).filter(({ pull }) => pull);
	const legs = ['L', 'R'].map((side) => [`leg${side}1`, `leg${side}2`, `foot${side}`].map((name) => named[name]));
	const sway = { at: [0, 0, 0], v: [0, 0, 0], was: null, speed: null };
	const arms = ['L', 'R'].map((side) => {
		const shoulder = named[`arm${side}1`];
		const elbow = named[`arm${side}2`];
		const wrist = named['hand' + side];
		return { side, shoulder, elbow, wrist, aLen: Math.hypot(...rest[elbow]), bLen: Math.hypot(...rest[wrist]), flex: 0, bend: null, away: [0, 0, 0, 1], ways: [null, null], prompt: 0 };
	});
	const below = new Set(bones.flatMap(({ name }, i) => (/^(root|hips|leg|foot|tail)/.test(name) ? [i] : [])));
	const armSide = new Map(arms.flatMap(({ side, shoulder, elbow, wrist }) =>
		[named['clav' + side], shoulder, elbow, wrist].map((bone) => [bone, side])));
	const matrices = new Float32Array(count * 12);
	const swings = swinging.map(([chain, stiffness, damping, wind, weight, end]) => ({
		stiffness, damping, wind, weight,
		links: chain.map((name, i) => {
			const bone = named[name];
			const next = chain[i + 1] ? named[chain[i + 1]] : null;
			const tip = next !== null ? rest[next] : end;
			return { bone, tip, at: null, speed: [0, 0, 0] };
		}),
	}));

	const tail = swings[2].links;
	/** How far the bag has dropped on its straps. */
	const load = { at: 0, v: 0 };

	let base = { name: 'title', t: 0 };
	let baseFade = null;
	let layers = [];
	let trick = 0;
	let thanks = 0;
	let fun = 0;
	let rested = 0;
	let next = null;
	let heat = 0;
	let pace = 0;
	let facing = 0;
	/** A spin takes his tail along. */
	let whirl;
	let spun = 0;
	let from;
	let axis;
	// The deck bites immediately. On a reversal the rider needs longer to cross it.
	const sample = { q: [], x: [] };
	const stance = { q: [], x: [] };

	// Blend ankle targets in deck space. Blending knee angles alone can slide a planted foot.
	function plant(share) {
		const { board, hips } = named;
		const [x, y, z, w] = sample.q[board];
		const back = [-x, -y, -z, w];
		for (const leg of legs) {
			let q = sample.q[hips];
			let at = sample.x[hips];
			for (const bone of leg) {
				at = plus(at, turned(q, rest[bone]));
				q = turnTimes(q, sample.q[bone]);
			}
			const foot = leg[2];
			const point = turned(back, plus(at, sample.x[board], -1));
			const angle = turnTimes(back, q);
			const prev = stance.q[foot];
			const side = prev ? sameSide(prev, angle) : 1;
			stance.x[foot] = share === 1 ? point : plus(stance.x[foot], plus(point, stance.x[foot], -1), share);
			stance.q[foot] = share === 1 ? angle : evened(prev.map((v, i) => v + (angle[i] * side - v) * share));
		}
	}

	/** Every part of him may take its own share of a clip: the board, his head, his arms, and what is below the belt. */
	function lay(name, t, share, deck = share, look = share, reach = share, low = share, counter = reach) {
		const throwing = THROWS.includes(name) ? name.at(-1) : null;
		const armShare = (side) => throwing && side !== throwing ? counter : reach;
		const clip = clips[name];
		const at = clip.loops ? ((t % clip.seconds) + clip.seconds) % clip.seconds : Math.min(t, clip.seconds);
		const f = Math.min(at * fps, clip.frames - 1);
		const a = clip.at + Math.floor(f);
		const b = Math.min(a + 1, clip.at + clip.frames - 1);
		const k = f - Math.floor(f);
		for (let i = 0; i < count; i++) {
			const q = pose.q[i];
			const ia = (a * count + i) * 4;
			const ib = (b * count + i) * 4;
			const to = evened(q.map((_, n) => turns[ia + n] + (turns[ib + n] - turns[ia + n]) * k));
			const side = sameSide(q, to);
			sample.q[i] = to;
			const mix = i === named.board ? deck : i === named.head || i === named.neck ? look : armSide.has(i) ? armShare(armSide.get(i)) : below.has(i) ? low : share;
			pose.q[i] = evened(q.map((v, n) => v + (to[n] * side - v) * mix));
		}
		moving.forEach((bone, m) => {
			sample.x[bone] ??= [];
			for (let i = 0; i < 3; i++) {
				const from = places[(a * moving.length + m) * 3 + i];
				const value = from + (places[(b * moving.length + m) * 3 + i] - from) * k;
				sample.x[bone][i] = value;
				pose.x[bone][i] += (value - pose.x[bone][i]) * (bone === named.board ? deck : low);
			}
		});
		plant(low);
		for (const arm of arms) mixArm(arm, armShare(arm.side));
		scaled.forEach((bone, m) => {
			if (share > 0.5) pose.s[bone] = scales[a * scaled.length + m];
		});
	}

	function play(name, { enter = 0.05, leave = 0.14, speed = 1, asked = false } = {}) {
		if (layers.length > 3) stop(layers.shift());
		layers.push({ name, t: 0, enter, leave, speed, asked });
		rested = 0;
	}

	/** What the player asked for shows at once. */
	function act(name, options) {
		const leaning = steering(name);
		if (!leaning || !SIGHS.includes(next?.name)) next = null;
		for (const layer of layers) {
			if (layer.cut || !isShow(layer) || (leaning && SIGHS.includes(layer.name))) continue;
			stop(layer, 0.16);
			if (layer.name === 'howl' && layer.t < 0.4) next = { name: 'howl', wait: 1.2 };
		}
		const busy = layers.some((layer) => (layer.name === 'slide' || TRICKS.includes(layer.name)) && clips[layer.name].seconds - layer.t > 0.16);
		if (busy && leaning) return;
		if (leaning) {
			// Two turns in one frame: only the last was meant, and nobody has seen the first.
			layers = layers.filter((layer) => !steering(layer.name) || layer.t > 0);
			const last = layers.findLast((layer) => steering(layer.name) && !layer.cut);
			if (last?.name === name && last.t < 0.12) return;
			if (last && last.t < 0.32) {
				// Keep the outgoing lean moving under the new one until the weight has shifted.
				options.enter = last.name === name ? 0.1 : 0.14;
			}
		}
		play(name, { ...options, asked: true });
	}

	const isShow = (layer) => SHOW[layer.name] && !layer.asked;
	const underSigh = (layer) => steering(layer.name) || THROWS.includes(layer.name);

	/** Fades an act out. */
	function stop(layer, seconds) {
		if (layer.cut !== undefined) return;
		// Let go of the strap before swinging out. Keep the original cutoff for the board and legs.
		layer.bodyCut = seconds;
		layer.cut = layer.name === 'hitch' ? 0.26 : seconds;
	}

	function showOff(name) {
		const rank = SHOW[name];
		const current = layers.find((layer) => isShow(layer) && !layer.cut);
		if (rank < Math.max(next ? SHOW[next.name] : 0, current ? SHOW[current.name] : 0)) return;
		next = { name, wait: SIGHS.includes(name) ? SIGH_PATIENCE : PATIENCE };
	}

	function takeTurn(dt) {
		if (!next) return;
		next.wait -= dt;
		const sigh = SIGHS.includes(next.name);
		if (layers.some((layer) => !isShow(layer) && !(sigh && underSigh(layer)) && clips[layer.name].seconds - layer.t > (sigh ? 0.3 : 0.2))) {
			if (next.wait <= 0) next = null;
			return;
		}
		for (const layer of layers) if (isShow(layer)) stop(layer, 0.12);
		play(next.name, { enter: 0.09, leave: 0.16 });
		next = null;
	}

	function ride(loop, speed, hot) {
		lay(loop.name, loop.t, 1);
		if (loop.name !== 'ride') return;
		if (speed > 0.01) lay('fast', loop.t, speed);
		if (hot > 0.01) lay('hot', loop.t, hot);
	}

	return {
		matrices,
		/** The bag: which way it is turned, and where in it a snack lies. */
		get bag() {
			const turn = world.q[named.pack];
			return { turn, snack: bag.snack, back: turned(turn, [0, -1, 0]), slot: (i) => plus(world.x[named.pack], turned(turn, plus(bag.slots[i], bones[named.pack].at, -1))) };
		},

		/** How deep a ball of that size is in the back of his head. */
		inHead(at, size) {
			return 0.375 + size - Math.hypot(...plus(plus(world.x[named.head], turned(world.q[named.head], [0, 0, 0.27])), at, -1));
		},

		/** The paw he throws with to that side. */
		hand: (side) => world.x[named[side < 0 ? 'middleL' : 'middleR']],

		get board() {
			return { at: world.x[named.board], turn: world.q[named.board] };
		},

		settle(name) {
			layers = [];
			next = null;
			heat = 0;
			base = { name, t: 0 };
			baseFade = null;
			for (const swing of swings) for (const link of swing.links) link.at = null;
			for (const spring of springs) spring.q = null;
			sway.was = null;
			for (const arm of arms) {
				arm.bend = arm.pole = null;
				arm.away = [0, 0, 0, 1];
				arm.ways = [null, null];
			}
			sway.at.fill(0);
			sway.v.fill(0);
			pace = 0;
			load.at = load.v = 0;
		},

		react(event) {
			if (event.type === 'land' || event.type === 'crash') load.v -= 0.9;
			if (event.type === 'catch') sway.v[2] -= 0.28;
			else if (event.type === 'smash') sway.v[1] -= 1.1;
			else if (base.name === 'gloat') return;
			else if (event.type === 'swerve') act(event.side < 0 ? 'left' : 'right', { enter: 0.095, leave: 0.09 });
			else if (event.type === 'jump') act(event.ramp ? 'spin' : TRICKS[trick++ % TRICKS.length], { enter: 0.085, leave: 0.12 });
			else if (event.type === 'slide') act('slide', { enter: 0.12, leave: 0.12 });
			else if (event.type === 'crash') act('crash', { enter: 0.03, leave: 0.18 });
			else if (event.type === 'throw') {
				if (!SIGHS.includes(next?.name)) next = null;
				layers = layers.filter((layer) => !THROWS.includes(layer.name));
				for (const layer of layers) if (isShow(layer) && !SIGHS.includes(layer.name)) stop(layer, 0.1);
				play(THROWS[event.side < 0 ? 0 : 1], { enter: 0.07, leave: 0.17, asked: true });
			} else if (event.type === 'deliver' && (event.full || event.last)) showOff(event.full ? 'howl' : THANKS[thanks++ % THANKS.length]);
			else if (event.type === 'moves') showOff(THANKS[thanks++ % THANKS.length]);
			else if (event.type === 'close') showOff(event.side < 0 ? 'whewL' : 'whewR');
		},

		/** body.hot: a full combo. clear: nothing to dodge soon. front: he faces us, 0 to 1. */
		step(dt, body) {
			if (body.loop !== base.name) {
				baseFade = { ...base, pace, heat, left: 0.25 };
				base = { name: body.loop, t: 0 };
				if (body.front) {
					next = null;
					for (const layer of layers) stop(layer, 0.15);
				}
			}
			rested = body.clear && !layers.length && !next ? rested + dt : 0;
			if (rested > 0.3) play(PLAY[fun++ % PLAY.length], { enter: 0.12, leave: 0.16 });
			base.t += dt;
			pace += (Math.min(1, body.pace) - pace) * Math.min(1, dt * 3);
			heat += ((body.hot ? 1 : 0) - heat) * Math.min(1, dt * 5);
			if (baseFade && (baseFade.left -= dt) <= 0) baseFade = null;
			if (baseFade) baseFade.t += dt;
			// Enter the celebration from the actual riding pose, including speed and combo.
			if (baseFade?.name === 'ride') {
				ride(baseFade, baseFade.pace, baseFade.heat);
				lay(base.name, base.t, ease(1 - baseFade.left / 0.25));
			} else {
				ride(base, pace, heat);
				if (baseFade) lay(baseFade.name, baseFade.t, ease(baseFade.left / 0.25));
			}
			takeTurn(dt);
			let calm = 1;
			for (const arm of arms) arm.prompt = 0;
			const sighing = (layer) => SIGHS.includes(layer.name);
			const busy = layers.some((layer) => underSigh(layer) && !layer.cut);
			for (const layer of [...layers.filter((one) => !sighing(one)), ...layers.filter(sighing)]) {
				layer.t += dt * layer.speed;
				const left = clips[layer.name].seconds - layer.t;
				const given = layer.cut === undefined ? 1 : Math.max(0, 1 - (layer.gone = (layer.gone ?? 0) + dt) / layer.cut);
				if (given <= 0 || left <= 0) continue;
				const bodyShare = layer.cut ? Math.max(0, 1 - layer.gone / layer.bodyCut) : 1;
				const share = Math.min(1, layer.t / layer.enter, left / layer.leave) * bodyShare;
				if (THROWS.includes(layer.name)) {
					// Whatever he is doing, only his upper half throws.
					// The other arm keeps balancing on the board, then follows the turn of his chest.
					const counter = 0.48 * ease(Math.min(1, layer.t / REACH, left / 0.21) * given);
					lay(layer.name, layer.t, ease(share), 0, ease(share), ease(share), 0, counter);
					const arm = arms[layer.name === 'throwL' ? 0 : 1];
					arm.prompt = Math.max(arm.prompt, 0.5 * ease(share)); // quick, but an arm all the same
					continue;
				}
				if (sighing(layer)) {
					layer.free ??= busy ? 0 : 1;
					layer.free += clamp((busy ? 0 : 1) - layer.free, -dt * 7, dt * 4);
					const all = ease(share);
					const free = all * ease(layer.free);
					if (!busy) for (const arm of arms) arm.prompt = Math.max(arm.prompt, 0.2 * free);
					lay(layer.name, layer.t, 0.6 * all + 0.4 * free, 0, 0.7 * all + 0.3 * free, free, 0.5 * all + 0.5 * free);
					continue;
				}
				const crouch = TRICKS.includes(layer.name) || layer.name === 'slide';
				const seconds = crouch ? 0.21 : REACH;
				if (layer.name === 'crash') for (const arm of arms) arm.prompt = Math.max(arm.prompt, 0.25 * ease(share));
				const reach = layer.name === 'crash' ? ease(share) : ease(Math.min(1, layer.t / seconds, left / seconds) * given);
				// Let the arms regain their swing gradually as he releases the board.
				for (const arm of arms) {
					if (!HOLDS[layer.name]?.includes(arm.side)) continue;
					calm = Math.min(calm, 1 - 0.75 * reach);
					arm.prompt = Math.max(arm.prompt, reach);
				}
				if (steering(layer.name)) {
					const lead = (seconds) => ease(Math.min(1, layer.t / seconds, left / layer.leave) * given);
					lay(layer.name, layer.t, ease(share), lead(0.075), lead(layer.enter * 0.7), reach);
				} else lay(layer.name, layer.t, ease(share), ease(share), ease(share), reach);
			}
			layers = layers.filter((layer) => layer.t < clips[layer.name].seconds && !(layer.gone >= layer.cut));

			bones.forEach((_, i) => hang(still, i, body));
			loosen(dt, body);
			const was = facing;
			const spins = layers.some(({ name }) => name === 'spin');
			const turning = spins || (body.front > 0 && body.front < 1);
			facing = (spins ? 2 * Math.atan2(...pose.q[named.root].slice(2)) : 0) + Math.PI * body.front;
			[from, axis] = [turning && axis ? axis : still.x[named.root], still.x[named.root]];
			spun = turning ? 0.6 : spun - dt;
			whirl = turnAbout([0, 0, 1], Math.sin(facing - was) * 0.9);
			const swingOf = new Map(swings.flatMap((swing) => swing.links.map((link) => [link.bone, [swing, link]])));
			for (let i = 0; i < count; i++) {
				const leg = legs.find((bonesOf) => bonesOf.includes(i));
				if (!leg) hang(world, i, body);
				else if (i === leg[0]) bend(leg);
				if (i === arms[0].shoulder || i === arms[1].shoulder) {
					const arm = arms[i === arms[0].shoulder ? 0 : 1];
					balance(arm, dt, calm);
					spare(arm, dt);
				}
				if (i === named.hips) world.x[i] = plus(world.x[i], sway.at);
				if (i === named.spine) world.q[i] = turnTimes(give(1), world.q[i]);
				if (i === named.head) world.q[i] = turnTimes(give(-0.6), world.q[i]);
				if (i === named.pack) {
					world.q[i] = turnTimes(give(-0.35), world.q[i]);
					world.x[i] = plus(world.x[i], [0, 0, load.at]);
				}
				const swinging = swingOf.get(i);
				if (swinging) swing(dt, body, ...swinging);
				const s = pose.s[i];
				const wide = bones[i].name.startsWith('eye') && s > 0 ? 1 : s;
				const about = turned(world.q[i], [bones[i].at[0] * wide, bones[i].at[1] * wide, bones[i].at[2] * s]);
				writeRows(matrices, i * 12, world.q[i], plus(world.x[i], about, -1), wide, wide, s);
			}
		},
	};

	function hang(to, i, body) {
		const { parent } = bones[i];
		const [q, x] = parent < 0 ? [body.turn, [body.x, 0, body.z]] : [to.q[parent], to.x[parent]];
		to.q[i] = turnTimes(q, pose.q[i]);
		to.x[i] = plus(x, turned(q, pose.x[i]));
	}

	// A hand leaving the strap sweeps a wide arc. Keep its angular speed even through the middle.
	function sweep(from, to, t) {
		if (t === 1) return to;
		const cosine = dot(unit(from), unit(to));
		if (cosine > 0.7 || cosine < -0.999) return plus(from, plus(to, from, -1), t);
		const arc = Math.acos(cosine);
		const a = Math.sin((1 - t) * arc) / Math.sin(arc);
		const b = Math.sin(t * arc) / Math.sin(arc);
		return from.map((v, i) => v * a + to[i] * b);
	}

	// Keep both segment directions in the same (shoulder) frame during a crossfade.
	// Mixing local rotations alone can straighten an elbow between two bent poses.
	function mixArm(arm, share) {
		const { shoulder, elbow, wrist } = arm;
		const upper = sample.q[shoulder];
		const lower = turnTimes(upper, sample.q[elbow]);
		const a = turned(upper, rest[elbow]);
		const b = turned(lower, rest[wrist]);
		const angle = Math.acos(clamp(dot(unit(a), unit(b)), -1, 1));
		arm.flex += (angle - arm.flex) * share;
		arm.a = sweep(arm.a, a, share);
		arm.b = sweep(arm.b, b, share);
		if (share === 1) return;
		const u = pose.q[shoulder];
		const v = turnTimes(u, pose.q[elbow]);
		const aim = (q, bone, to) => turnTimes(turnBetween(unit(turned(q, rest[bone])), unit(to)), q);
		pose.q[shoulder] = aim(u, elbow, arm.a);
		pose.q[elbow] = turnTimes(inverse(pose.q[shoulder]), aim(v, wrist, arm.b));
	}

	// An arm is a bent stick, not a rope: it swings from the shoulder as one piece, and only the act itself bends the elbow.
	function balance(arm, dt, calm) {
		const { side, shoulder, elbow, wrist, aLen, bLen } = arm;
		const up = world.q[shoulder];
		const fore = turnTimes(up, pose.q[elbow]);
		const a = turned(up, rest[elbow]);
		const b = turned(fore, rest[wrist]);
		const chest = world.q[named.chest];
		const sign = side === 'L' ? -1 : 1;
		const riding = base.name === 'ride' ? (baseFade ? 1 - baseFade.left / 0.25 : 1) : 0;
		const ride = riding * calm;
		const t = base.t + (side === 'L' ? 0 : 1.3);
		const drift = ride * (Math.sin(t * 2.37) + Math.sin(t * 3.71 + 0.8)) * 0.008;
		const whole = plus(plus(a, b), sway.at, 0.6 * ride);
		whole[1] += drift;
		const pull = EASY + (PROMPT - EASY) * Math.max(arm.prompt, 1 - riding);
		const line = steady(arm, 0, whole, pull, dt);
		arm.bend ??= { at: [arm.flex], v: [0] };
		follow(arm.bend, [arm.flex], pull, dt);
		const flex = clamp(arm.bend.at[0], 0.4, 2.4);
		const reach = Math.sqrt(aLen ** 2 + bLen ** 2 + 2 * aLen * bLen * Math.cos(flex));
		const along = (aLen ** 2 - bLen ** 2 + reach ** 2) / (2 * reach);
		const plane = (v) => plus(v, line, -dot(v, line));
		let pole = plane(a);
		// Near full extension the plane is ill-defined. Retain the previous bend in chest space.
		const support = arm.pole ?? [sign * 0.4, -0.65, -0.75];
		const supportWeight = Math.max(0, 0.42 * aLen - Math.hypot(...pole));
		pole = plane(steady(arm, 1, plus(pole, plane(turned(chest, support)), supportWeight), pull, dt));
		// Keep the elbow on a continuous arc around the shoulder-to-wrist line.
		// This turns the hinge without delaying the paw or changing its target.
		if (arm.pole) {
			const previous = unit(plane(turned(chest, arm.pole)));
			const angle = Math.atan2(dot(line, cross(previous, pole)), dot(previous, pole));
			const limit = 21 * dt;
			if (Math.abs(angle) > limit) pole = turned(turnAbout(line, Math.sign(angle) * limit), previous);
		}
		arm.pole = turned(inverse(chest), unit(pole));
		const joint = plus(line.map((v) => v * along), unit(pole), Math.sqrt(Math.max(0, aLen ** 2 - along ** 2)));
		const lower = plus(line.map((v) => v * reach), joint, -1);
		const upperQ = turnTimes(turnBetween(unit(a), unit(joint)), up);
		const lowerQ = turnTimes(turnBetween(unit(b), unit(lower)), fore);
		world.q[shoulder] = upperQ;
		pose.q[elbow] = turnTimes(inverse(upperQ), lowerQ);
	}

	/**
	 * Which way a part of his arm points. His chest twists and bows under him several times a second, and arms that were fixed to it would be
	 * whipped about. A rider's arms are heavy: they keep their direction over the board, and come round to a new one without a swing past it.
	 */
	function steady({ ways }, part, way, pull, dt) {
		const board = world.q[named.root];
		const to = unit(turned(inverse(board), way));
		const now = (ways[part] ??= { at: to, v: [0, 0, 0] });
		follow(now, to, pull, dt);
		return turned(board, unit(now.at));
	}

	/** Brings numbers to where they should be as fast as they can go without shooting past it. */
	function follow(now, to, pull, dt) {
		const steps = Math.max(1, Math.ceil(dt / 0.008));
		const h = dt / steps;
		for (let n = 0; n < steps; n++) {
			now.v = now.v.map((v, i) => v + ((to[i] - now.at[i]) * pull - 2 * v) * pull * h);
			now.at = now.at.map((v, i) => v + now.v[i] * h);
		}
	}

	/** Mixed clips can take a paw through his cheek: the arm swings clear. */
	function spare(state, dt) {
		const { shoulder: arm, side, away } = state;
		const skull = world.q[named.head];
		const lay = world.q[arm];
		const eased = (to, rate) => evened(away.map((v, i) => to[i] + (v - to[i]) * Math.exp(-dt * rate)));
		let turn = eased([0, 0, 0, 1], 14);
		world.q[arm] = turnTimes(turn, lay);
		const s = side === 'R' ? 1 : -1;
		// Allow the elbow and a low wrist to slide along the side of the jacket.
		const chest = world.q[named.chest];
		const outwards = turned(chest, [s, 0, 0]);
		for (const bone of [named[`arm${side}2`], named['hand' + side]]) {
			hang(world, named[`arm${side}2`]);
			hang(world, bone);
			const reach = plus(world.x[bone], world.x[arm], -1);
			const local = turned(inverse(chest), plus(world.x[bone], world.x[named.chest], -1));
			const space = 0.265 - s * local[0] - 1.4 * local[1] ** 2;
			if (space <= 0 || local[2] > 0.14) continue;
			turn = turnTimes(turnBetween(unit(reach), unit(plus(reach, outwards, Math.min(0.08, space)))), turn);
			world.q[arm] = turnTimes(turn, lay);
		}
		for (const [tip, x, y, z] of tips) {
			const finger = named[tip + side];
			for (const i of [named[`arm${side}2`], named[`hand${side}`], finger]) hang(world, i);
			const end = plus(world.x[finger], turned(world.q[finger], [s * x, y, z]));
			const at = turned([-skull[0], -skull[1], -skull[2], skull[3]], plus(end, world.x[named.head], -1));
			let most = 0;
			let out;
			for (const [middle, size] of face) {
				const seen = at.map((v, i) => (v - middle[i] * (i ? 1 : s)) / size[i]);
				const deep = (1 - Math.hypot(...seen)) * size[2];
				if (deep > most) [most, out] = [deep, unit(seen)];
			}
			const from = plus(end, world.x[arm], -1);
			if (out) turn = turnTimes(turnBetween(unit(from), unit(plus(from, turned(skull, out), most))), turn);
			world.q[arm] = turnTimes(turn, lay);
		}
		state.away = eased(turn, 80);
		world.q[arm] = turnTimes(state.away, lay);
	}

	/** Bones run after their pose on springs, the hips after the board. */
	function loosen(dt, body) {
		const now = [body.x, 0, body.z];
		const speed = sway.was && dt > 0 ? plus(now, sway.was, -1).map((v) => v / dt) : [0, 0, 0];
		if (sway.was && sway.speed) sway.v = sway.v.map((v, i) => v - Math.max(-9, Math.min(9, speed[i] - sway.speed[i])) * INERTIA[i]);
		sway.speed = sway.was && speed;
		sway.was = now;
		const steps = Math.max(1, Math.ceil(dt / 0.008));
		const h = dt / steps;
		for (let n = 0; n < steps; n++) {
			for (let i = 0; i < 3; i++) {
				sway.v[i] -= (sway.at[i] * 330 + sway.v[i] * 26) * h;
				sway.at[i] = Math.max(-GIVE[i], Math.min(GIVE[i] * (i > 1 ? 0.3 : 1), sway.at[i] + sway.v[i] * h));
			}
			load.v -= (load.at * 420 + load.v * 17) * h;
			load.at = clamp(load.at + load.v * h, -0.035, 0.03);
			for (const spring of springs) {
				const to = pose.q[spring.bone];
				spring.q ??= to;
				const side = sameSide(spring.q, to);
				spring.v = spring.v.map((v, i) => v + ((to[i] * side - spring.q[i]) * spring.pull - v * 1.25) * spring.pull * h);
				spring.q = plus(spring.q, spring.v, h);
			}
		}
		for (const { bone, q } of springs) pose.q[bone] = evened(q);
	}

	/** Leaning after his hips. */
	function give(share) {
		return turnTimes(turnAbout([1, 0, 0], sway.at[2] * 2.2 * share), turnAbout([0, 1, 0], sway.at[0] * 1.7 * share));
	}

	/** The foot stays on the board; the knee goes where thigh and shin meet. */
	function bend([thigh, shin, foot]) {
		const { board } = named;
		still.x[foot] = plus(still.x[board], turned(still.q[board], stance.x[foot]));
		still.q[foot] = turnTimes(still.q[board], stance.q[foot]);
		const hip = plus(world.x[named.hips], turned(world.q[named.hips], rest[thigh]));
		const [a, b] = [shin, foot].map((bone) => Math.hypot(...rest[bone]));
		const to = plus(still.x[foot], hip, -1);
		const line = unit(to);
		const far = Math.min(Math.hypot(...to), (a + b) * 0.998);
		const was = plus(still.x[shin], still.x[thigh], -1);
		const along = (a * a - b * b + far * far) / (2 * far);
		const knee = plus(plus(hip, line, along), unit(plus(was, line, -dot(was, line))), Math.sqrt(Math.max(0, a * a - along * along)));
		const point = (bone, before, after) => {
			world.q[bone] = turnTimes(turnBetween(unit(before), unit(after)), still.q[bone]);
		};
		point(thigh, was, plus(knee, hip, -1));
		point(shin, plus(still.x[foot], still.x[shin], -1), plus(still.x[foot], knee, -1));
		world.q[foot] = still.q[foot];
		[world.x[thigh], world.x[shin], world.x[foot]] = [hip, knee, still.x[foot]];
	}

	function keepOff(at, room) {
		const [low, high] = [world.x[named.hips], world.x[named.chest]];
		const t = (at[2] - low[2]) / Math.max(0.1, high[2] - low[2]);
		if (t < -0.6 || t > 1.7) return;
		const away = [0, 1].map((i) => at[i] - low[i] - (high[i] - low[i]) * t);
		const far = Math.hypot(...away) || 1;
		if (far < room) for (const i of [0, 1]) at[i] += away[i] * (room / far - 1);
	}

	/** His tail does not hang down onto his shoes. */
	function overShoes(at) {
		const low = world.x[named.board][2] + 0.32;
		if (at[2] >= low) return false;
		at[2] = low;
		return true;
	}

	/** His tail goes out of the bag the shortest way: below, behind or beside it. */
	function underBag(at) {
		const { chest, pack } = named;
		const turn = turnTimes(world.q[chest], pose.q[pack]);
		const middle = plus(plus(world.x[chest], turned(world.q[chest], rest[pack])), turned(turn, plus(bag.at, bones[pack].at, -1)));
		const local = turned(inverse(turn), plus(at, middle, -1));
		const room = bag.half.map((v) => v + TAIL);
		if (local.some((v, i) => Math.abs(v) >= room[i])) return false;
		const ways = [room[0] - Math.abs(local[0]), room[1] + local[1], room[2] + local[2]];
		const i = ways.indexOf(Math.min(...ways));
		local[i] = room[i] * (i || local[0] < 0 ? -1 : 1);
		plus(middle, turned(turn, local)).forEach((v, i) => (at[i] = v));
		return true;
	}

	function swing(dt, body, { stiffness, damping, wind, weight }, link) {
		const head = world.x[link.bone];
		const arm = turned(world.q[link.bone], link.tip);
		const long = Math.hypot(...arm);
		const target = plus(head, arm);
		if (!link.at) {
			link.at = [...target];
			link.speed = [0, 0, 0];
		}
		link.at = plus(axis, turned(whirl, plus(link.at, from, -1)));
		link.speed = turned(whirl, link.speed);
		const gust = body.speed * wind * Math.cos(facing / 2) ** 4 * (1 + 0.35 * Math.sin(base.t * 13 + link.bone) + 0.25 * Math.sin(base.t * 23.7 + link.bone * 2));
		const push = [Math.sin(base.t * 9 + link.bone * 1.7) * gust * 0.35, -gust, -9.8 * weight + Math.sin(base.t * 17 + link.bone * 1.1) * gust * 0.55];
		const steps = Math.max(1, Math.ceil(dt / 0.008));
		const h = dt / steps;
		for (let n = 0; n < steps; n++) {
			for (let i = 0; i < 3; i++) {
				link.speed[i] += ((target[i] - link.at[i]) * stiffness + push[i] - link.speed[i] * damping) * h;
				link.at[i] += link.speed[i] * h;
			}
		}
		if (tail.includes(link)) {
			keepOff(link.at, 0.43);
			if (spun > 0 && Math.abs(facing) < 0.3) link.at[1] += Math.min(0, world.x[named.hips][1] - 0.1 - link.at[1]) * 0.5;
		}
		const want = unit(arm);
		let got = unit(plus(link.at, head, -1));
		const off = 1 - dot(want, got);
		if (off > 0.45) got = unit(got.map((v, i) => want[i] + (v - want[i]) * Math.sqrt(0.45 / off)));
		link.at = plus(head, got, long);
		if (tail.includes(link)) {
			// Bent out of the bag, a link keeps its length, so it takes a few goes.
			for (let n = 0; n < 4 && (overShoes(link.at) | underBag(link.at)); n++) link.at = plus(head, unit(plus(link.at, head, -1)), long);
			got = unit(plus(link.at, head, -1));
		}
		world.q[link.bone] = turnTimes(turnBetween(want, got), world.q[link.bone]);
	}
}
