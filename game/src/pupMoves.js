// How Wonton moves: clips from Blender are layered, his body follows on springs, ears and tail fly.
import { cross, dot, evened, plus, turnAbout, turnBetween, turnTimes, turned, unit, writeRows } from './gl.js';
import { GRAB_SECONDS } from './dodgeThrowSmash.js';

const TRICKS = ['grab', 'shuffle', 'spin'];
/** For fun. */
const PLAY = ['push', 'hitch', 'surf'];
const THANKS = ['deliver', 'pump'];
const THROWS = ['throwL', 'throwR'];
/** Showing off: the higher number wins. */
const SHOW = { push: 0.5, surf: 0.5, hitch: 0.5, deliver: 1, pump: 1, whewL: 2, whewR: 2, howl: 3, hello: 4 };
/** The paws that are busy with a strap or the board: his arms swing less. */
const HOLDS = { hitch: 'L', grab: 'R', spin: 'LR' };
const PATIENCE = 0.45;
/** Close calls come in the middle of an act. The sigh waits for its end, and goes on through a turn or a throw: those get his arms, it keeps the rest. */
const SIGHS = ['whewL', 'whewR'];
/** These go on while he turns: his weight does the one, the rest of him the other. */
const LASTING = [...SIGHS, 'hello'];
const LONG_PATIENCE = 1.1;
/** Seconds his arms take from one act to the next. */
const REACH = 0.18;
/** How closely an arm follows what an act asks of it, per second: at ease, and when a paw has to be there in time. */
const EASY = 34;
/** In a carve his outer arm is thrown up and opens, the inner one drops and folds: how far (radians), at what speed to the side (m/s), and how fast. */
const BANK = 0.40;
const BANK_SPEED = 3.5;
const BANK_PULL = 30;
/** While he just rides he holds his arms. Per second, how fast that hold gives way to what the clip does. */
const HOLD = 3;
/** How far a sleeve may turn about itself before it gives way (radians), and how much of the rest it still follows: wrung any further, cloth folds up at the shoulder. */
const WRING = 0.9;
const WRUNG = 0.35;
/** Radians a second: a sleeve that has to come round to its other side is seen to turn, not to jump. */
const UNWIND = 12;
/** A landing pulls both arms down, and they come up again: at first by so much (radians a second). */
const LANDED = 9;
const PROMPT = 60;
/** His hips lag behind the board: how much, and how far at most. */
const INERTIA = [0.105, 0, 0.105];
const GIVE = [0.09, 0.05, 0.12];

const ease = (t) => t * t * (3 - 2 * t);
/** Smooth C1 plateau envelope: rises [a,b], holds [b,c], falls [c,d]. */
const bell = (t, a, b, c, d) => (t <= a || t >= d ? 0 : t < b ? ease((t - a) / (b - a)) : t <= c ? 1 : ease((d - t) / (d - c)));
const inverse = ([x, y, z, w]) => [-x, -y, -z, w];
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
/** How high the forearm comes in a throw. */
const LIFT = 0.16;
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
		return { side, shoulder, elbow, wrist, aLen: Math.hypot(...rest[elbow]), bLen: Math.hypot(...rest[wrist]), flex: 0, bend: null, away: [0, 0, 0, 1], ways: [null, null], prompt: 0, clear: 0, cruise: 0, hold: null, holding: 0, throwing: [0, 0, 0] };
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
	/** How far his arms are tipped to the side he goes, and how far both are thrown up. */
	const bank = { at: [0, 0], v: [0, 0] };
	/** Smooth air-lift, dive, and landing-compression phases driven by owl lift events. */
	const air = { hang: 0, dive: 0, t: 0, aloft: false, diving: false };
	const slam = { age: 1, life: 0.48, power: 0 };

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
	function lay(name, t, share, deck = share, look = share, reach = share, low = share, counter = reach, hips = low) {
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
			const mix = i === named.board ? deck : i === named.hips ? hips : below.has(i) ? low :
				i === named.head || i === named.neck ? look : armSide.has(i) ? armShare(armSide.get(i)) : share;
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
		// Layers expire with their clips. A burst of steering must not evict a wave mid-turn.
		layers.push({ name, t: 0, enter, leave, speed, asked });
		rested = 0;
	}

	/** What the player asked for shows at once. */
	function act(name, options) {
		const leaning = steering(name);
		if (!leaning || !LASTING.includes(next?.name)) next = null;
		for (const layer of layers) {
			if (layer.cut || !isShow(layer) || (leaning && LASTING.includes(layer.name))) continue;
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
	const beneath = (layer) => steering(layer.name) || THROWS.includes(layer.name);

	/** Fades an act out. */
	function stop(layer, seconds) {
		if (layer.cut !== undefined) return;
		// Let go of the strap before swinging out. Keep the original cutoff for the board and legs.
		layer.bodyCut = seconds;
		// A head that looks back needs longer to come round than the rest of him.
		layer.cut = layer.name === 'hitch' ? 0.26 : layer.name === 'hello' ? 0.38 : seconds;
	}

	function showOff(name) {
		const rank = SHOW[name];
		const current = layers.find((layer) => isShow(layer) && !layer.cut);
		if (rank < Math.max(next ? SHOW[next.name] : 0, current ? SHOW[current.name] : 0)) return;
		next = { name, wait: LASTING.includes(name) ? LONG_PATIENCE : PATIENCE };
	}

	function takeTurn(dt) {
		if (!next) return;
		next.wait -= dt;
		const lasting = LASTING.includes(next.name);
		const overlap = next.name === 'hello' ? 0.13 : lasting ? 0.3 : 0.2;
		if (layers.some((layer) => !isShow(layer) && !(lasting && beneath(layer)) && clips[layer.name].seconds - layer.t > overlap)) {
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

	const greeting = () => layers.some((layer) => layer.name === 'hello');

	return {
		matrices,
		/** He is waving at us. */
		get greeting() {
			return greeting();
		},
		/** The bag: which way it is turned, where a snack lies, and the four top strap anchors owls grip in flight. */
		get bag() {
			const turn = world.q[named.pack];
			const center = plus(world.x[named.pack], turned(turn, plus(bag.at, bones[named.pack].at, -1)));
			const [hx, hy, hz] = bag.half;
			const anchors = [
				[-hx * 0.84, hy * 0.72, hz * 0.88],
				[hx * 0.84, hy * 0.72, hz * 0.88],
				[-hx * 0.88, -hy * 0.75, hz * 0.92],
				[hx * 0.88, -hy * 0.75, hz * 0.92],
			];
			return {
				turn, snack: bag.snack, back: turned(turn, [0, -1, 0]), center,
				slot: (i) => plus(world.x[named.pack], turned(turn, plus(bag.slots[i], bones[named.pack].at, -1))),
				strap: (i) => plus(center, turned(turn, anchors[i & 3])),
			};
		},

		/** How deep a ball of that size is in the back of his head. */
		inHead(at, size) {
			return 0.375 + size - Math.hypot(...plus(plus(world.x[named.head], turned(world.q[named.head], [0, 0, 0.27])), at, -1));
		},

		/** The paw he throws with to that side. */
		hand: (side) => world.x[named[side < 0 ? 'middleL' : 'middleR']],

		/** Top of Wonton's head in world space, used for dizzy stars and spilled-box gags on a rough shift. */
		get crown() {
			return plus(world.x[named.head], turned(world.q[named.head], [0, 0, 0.34]));
		},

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
				arm.bend = arm.pole = arm.hold = arm.wrung = arm.worn = null;
				arm.away = [0, 0, 0, 1];
				arm.ways = [null, null];
				arm.clear = 0;
			}
			sway.at.fill(0);
			sway.v.fill(0);
			pace = 0;
			load.at = load.v = 0;
			bank.at.fill(0);
			bank.v.fill(0);
			Object.assign(air, { hang: 0, dive: 0, t: 0, aloft: false, diving: false });
			Object.assign(slam, { age: 1, life: 0.48, power: 0 });
		},

		react(event) {
			if (event.type === 'land') {
				load.v -= air.aloft && !air.diving ? 1.2 : 0.9;
				bank.v[1] -= LANDED;
				if (air.aloft && !air.diving && slam.power < 0.6) Object.assign(slam, { age: 0, life: 0.34, power: 0.46 });
			} else if (event.type === 'crash') load.v -= 0.9;
			if (event.type === 'catch') sway.v[2] -= 0.28;
			else if (event.type === 'smash') sway.v[1] -= 1.1;
			else if (event.type === 'lift') {
				// Smoothly interrupt any running jump spin, slide or show-off pose so Wonton faces forward as the owls lift him.
				next = null;
				for (const layer of layers) {
					if (!layer.cut && (TRICKS.includes(layer.name) || layer.name === 'slide' || isShow(layer))) stop(layer, 0.14);
				}
				air.t = 0;
				load.v += 1.45;
			} else if (event.type === 'dive') {
				next = null;
				for (const layer of layers) if (!layer.cut) stop(layer, 0.08);
			} else if (event.type === 'strike') {
				Object.assign(slam, { age: 0, life: 0.48, power: 1 });
				load.v -= 2.2;
			} else if (event.type === 'turbo') showOff('hello');
			else if (event.type === 'swerve') act(event.side < 0 ? 'left' : 'right', { enter: 0.095, leave: 0.09 });
			else if (event.type === 'jump') act(event.ramp ? 'spin' : TRICKS[trick++ % TRICKS.length], { enter: 0.085, leave: 0.12 });
			else if (event.type === 'slide') act('slide', { enter: 0.12, leave: 0.12 });
			else if (event.type === 'crash') act('crash', { enter: 0.03, leave: 0.18 });
			else if (event.type === 'throw') {
				if (greeting()) return; // his paw is busy: the snack leaves the bag by itself
				if (!LASTING.includes(next?.name)) next = null;
				// The throw before hands over to this one, so two in a row are one movement.
				for (const layer of layers) if (THROWS.includes(layer.name) && !layer.cut) stop(layer, 0.09);
				for (const layer of layers) if (isShow(layer) && !LASTING.includes(layer.name)) stop(layer, 0.1);
				play(THROWS[event.side < 0 ? 0 : 1], { enter: 0.07, leave: 0.17, asked: true });
			} else if (event.type === 'deliver' && (event.full || event.last)) showOff(event.full ? 'howl' : THANKS[thanks++ % THANKS.length]);
			else if (event.type === 'moves') showOff(THANKS[thanks++ % THANKS.length]);
			else if (event.type === 'close') showOff(event.side < 0 ? 'whewL' : 'whewR');
		},

		/** body.hot: a full combo. clear: nothing to dodge soon. */
		step(dt, body) {
			if (body.loop !== base.name) {
				baseFade = { ...base, pace, heat, left: 0.25 };
				base = { name: body.loop, t: 0 };
			}
			const aloft = Boolean(body.aloft) && base.name === 'ride';
			const diving = Boolean(body.diving) && aloft;
			const lifting = aloft && !diving && (body.lift ?? 0) > 0;
			if (aloft && !air.aloft) air.t = 0;
			if (aloft) air.t += dt;
			air.aloft = aloft;
			air.diving = diving;
			const hangGoal = aloft && !diving ? (lifting ? 1 : 0.45) : 0;
			air.hang += clamp(hangGoal - air.hang, -dt * 8.5, dt * 6.5);
			air.dive += clamp((diving ? 1 : 0) - air.dive, -dt * 10, dt * 11);
			if (slam.age < slam.life) slam.age = Math.min(slam.life, slam.age + dt);
			const slamU = slam.age < slam.life ? slam.age / slam.life : 1;
			const compress = slamU >= 1 ? 0 : (
				slamU < 0.20 ? ease(slamU / 0.20)
				: slamU < 0.65 ? (1 - ease((slamU - 0.20) / 0.45)) * 1.16 - 0.16
				: -0.16 * (1 - ease((slamU - 0.65) / 0.35))
			) * slam.power;
			const lifted = ease(air.hang);
			const dive = ease(air.dive);
			// He hangs from his bag like a pendulum: hauled up, his legs trail behind and swing back twice; in a turn they come last.
			const hauled = Math.max(0, air.t - GRAB_SECONDS);
			const tug = bell(hauled, 0, 0.06, 0.15, 0.36) * lifted;
			const swingX = (Math.sin(air.t * 2.3) * 0.07 - bank.at[0] * 0.9) * lifted;
			const swingY = (Math.sin(air.t * 1.9) * 0.05 + 0.62 * Math.exp(-hauled * 1.9) * Math.sin(hauled * 5.6)) * lifted;
			const airPose = { lifted, dive, compress, t: air.t, hauled };

			rested = body.clear && !aloft && slamU >= 1 && !layers.length && !next ? rested + dt : 0;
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
			let calm = 1, riding = 1, waving = 0, holding = 1;
			let interrupt = 0;
			const reached = arms.map(() => [0, 0, 0]);
			for (const arm of arms) arm.prompt = 0;
			const lasting = (layer) => LASTING.includes(layer.name);
			const busy = layers.some((layer) => beneath(layer) && !layer.cut);
			for (const layer of [...layers.filter((one) => !lasting(one)), ...layers.filter(lasting)]) {
				layer.t += dt * layer.speed;
				const left = clips[layer.name].seconds - layer.t;
				const given = layer.cut === undefined ? 1 : Math.max(0, 1 - (layer.gone = (layer.gone ?? 0) + dt) / layer.cut);
				if (given <= 0 || left <= 0) continue;
				const bodyShare = layer.cut ? Math.max(0, 1 - layer.gone / layer.bodyCut) : 1;
				const share = Math.min(1, layer.t / layer.enter, left / layer.leave) * bodyShare;
				if (layer.name !== 'hello') riding *= 1 - ease(share) * (steering(layer.name) ? 0.35 : 1);
				if (!steering(layer.name) && !THROWS.includes(layer.name)) holding *= 1 - ease(share);
				if (THROWS.includes(layer.name)) {
					// Only the upper body throws; the opposite arm stays compact and steady on the board.
					const counter = 0.22 * ease(Math.min(1, layer.t / REACH, left / 0.21) * given);
					lay(layer.name, layer.t, ease(share), 0, ease(share), ease(share), 0, counter);
					// The body and the shoulder lead, the elbow follows, the wrist comes last.
					const stages = [bell(layer.t, 0, 0.07, 0.27, 0.44), bell(layer.t, 0.02, 0.10, 0.28, 0.45), bell(layer.t, 0.03, 0.12, 0.29, 0.46)];
					const own = reached[layer.name === 'throwL' ? 0 : 1];
					stages.forEach((stage, k) => (own[k] = Math.max(own[k], stage * given)));
					continue;
				}
				if (lasting(layer)) {
					layer.free ??= busy ? 0 : 1;
					layer.free += clamp((busy ? 0 : 1) - layer.free, -dt * 7, dt * 4);
					const all = ease(share);
					const free = all * ease(layer.free);
					if (layer.name === 'hello') {
						// Turn from the waist without moving the feet or replacing the lean.
						const turn = ease(Math.min(1, layer.t / 0.15, left / 0.20)) * ease(given);
						waving = turn;
						for (const arm of arms) arm.prompt = Math.max(arm.prompt, 0.72 * turn);
						const hips = turn * (0.58 + 0.42 * ease(layer.free));
						lay(layer.name, layer.t, turn, 0, turn, turn, 0, turn, hips);
						continue;
					}
					if (!busy) for (const arm of arms) arm.prompt = Math.max(arm.prompt, 0.2 * free);
					lay(layer.name, layer.t, 0.6 * all + 0.4 * free, 0, 0.7 * all + 0.3 * free, free, 0.5 * all + 0.5 * free);
					continue;
				}
				const crouch = TRICKS.includes(layer.name) || layer.name === 'slide';
				if (crouch || layer.name === 'crash') {
					const yieldShare = layer.name === 'crash' ? ease(Math.min(1, layer.t / 0.10)) : ease(share);
					interrupt = Math.max(interrupt, yieldShare);
				}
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

			// A second throw may start before the arm is back: it goes on from where the arm is.
			arms.forEach((arm, k) => {
				const keep = base.name === 'ride' && !aloft ? 1 - interrupt : 0;
				arm.throwing = arm.throwing.map((was, stage) => Math.max(reached[k][stage] * keep, was - dt / 0.2, 0));
				arm.prompt = Math.max(arm.prompt, 0.68 * arm.throwing[0], 0.55 * dive, 0.45 * Math.max(0, compress));
			});
			const [leftLead, rightLead] = arms.map((arm) => arm.throwing[0]);
			const twist = leftLead - rightLead, reaching = rightLead + leftLead > 0;

			bones.forEach((_, i) => hang(still, i, body));
			// Offset the board in still space too so bend(leg) keeps both shoes planted through dangle, dive tuck, and landing squat.
			if (lifted > 0.001 || dive > 0.001 || Math.abs(compress) > 0.001) {
				const boardIdx = named.board;
				const boardShift = [
					swingX * 0.55,
					-0.06 * dive - 0.62 * swingY,
					-0.08 * lifted - 0.07 * tug + 0.15 * dive - 0.045 * Math.max(0, compress),
				];
				const boardTilt = turnTimes(
					turnAbout([1, 0, 0], -0.13 * lifted - swingY * 0.8 - 0.54 * dive),
					turnAbout([0, 1, 0], -swingX * 0.75),
				);
				still.x[boardIdx] = plus(still.x[boardIdx], turned(body.turn, boardShift));
				still.q[boardIdx] = turnTimes(still.q[boardIdx], boardTilt);
			}
			loosen(dt, body);
			const was = facing;
			const spins = layers.some(({ name, cut }) => name === 'spin' && cut === undefined);
			facing = spins ? 2 * Math.atan2(...pose.q[named.root].slice(2)) : 0;
			[from, axis] = [spins && axis ? axis : still.x[named.root], still.x[named.root]];
			spun = spins ? 0.6 : spun - dt;
			whirl = turnAbout([0, 0, 1], Math.sin(facing - was) * 0.9);
			const swingOf = new Map(swings.flatMap((swing) => swing.links.map((link) => [link.bone, [swing, link]])));
			for (let i = 0; i < count; i++) {
				const leg = legs.find((bonesOf) => bonesOf.includes(i));
				if (!leg) hang(world, i, body);
				else if (i === leg[0]) bend(leg);
				if (i === named.board && (lifted > 0.001 || dive > 0.001 || Math.abs(compress) > 0.001)) {
					world.x[i] = still.x[i];
					world.q[i] = still.q[i];
				}
				if (i === arms[0].shoulder || i === arms[1].shoulder) {
					const arm = arms[i === arms[0].shoulder ? 0 : 1];
					arm.cruise = riding * (1 - waving) * (1 - Math.max(lifted, dive, Math.max(0, compress)));
					arm.holding = holding;
					balance(arm, dt, calm, arms[arm === arms[0] ? 1 : 0].throwing[0], airPose);
					if (base.name === 'ride') carry(arm, arm.side === 'L' ? arm.cruise : riding * (1 - Math.max(lifted, dive)), dt);
					spare(arm, dt);
				}
				if (i === named.hips) {
					world.x[i] = plus(world.x[i], sway.at);
					if (lifted > 0.001 || dive > 0.001 || Math.abs(compress) > 0.001) {
						const hipDrop = [swingX * 0.26, -0.02 * dive - 0.30 * swingY, -0.07 * tug - 0.02 * lifted - 0.09 * dive - 0.22 * compress];
						world.x[i] = plus(world.x[i], turned(body.turn, hipDrop));
					}
				}
				if (i === named.spine) {
					world.q[i] = turnTimes(give(1), world.q[i]);
					if (twist) world.q[i] = turnTimes(world.q[i], turnAbout([0, 0, 1], twist * 0.11));
					if (lifted > 0.001 || dive > 0.001 || Math.abs(compress) > 0.001) {
						const pitch = 0.07 * lifted + swingY - 0.26 * dive - 0.20 * compress;
						const roll = swingX * 0.52;
						world.q[i] = turnTimes(world.q[i], turnTimes(turnAbout([1, 0, 0], pitch), turnAbout([0, 1, 0], roll)));
					}
				}
				if (i === named.chest) {
					if (twist) world.q[i] = turnTimes(world.q[i], turnTimes(turnAbout([0, 0, 1], twist * 0.09), turnAbout([0, 1, 0], -twist * 0.02)));
					if (lifted > 0.001 || dive > 0.001 || Math.abs(compress) > 0.001) {
						const pitch = 0.05 * lifted + 0.06 * tug - 0.22 * dive - 0.14 * compress;
						world.q[i] = turnTimes(world.q[i], turnAbout([1, 0, 0], pitch));
					}
				}
				if (lifted > 0.001 || tug > 0.001) {
					// Shoulders shrug upward first as the owls haul the backpack straps skyward.
					const shrug = 0.16 * lifted + 0.12 * tug;
					if (i === named.clavL) world.q[i] = turnTimes(world.q[i], turnAbout([0, 1, 0], shrug));
					if (i === named.clavR) world.q[i] = turnTimes(world.q[i], turnAbout([0, 1, 0], -shrug));
				}
				if (reaching) {
					arms.forEach((arm, k) => {
						const [lead, , whip] = arm.throwing, out = k ? -1 : 1;
						if (i === named['clav' + arm.side]) world.q[i] = turnTimes(world.q[i], turnTimes(turnAbout([0, 1, 0], out * 0.06 * lead), turnAbout([0, 0, 1], out * 0.05 * lead)));
						if (i === named['hand' + arm.side]) world.q[i] = turnTimes(world.q[i], turnTimes(turnAbout([0, 1, 0], out * 0.3 * whip), turnAbout([0, 0, 1], out * 0.18 * whip)));
					});
				}
				if (i === named.head) {
					world.q[i] = turnTimes(give(-0.6), world.q[i]);
					if (lifted > 0.001 || dive > 0.001 || Math.abs(compress) > 0.001) {
						const look = -0.10 * lifted + 0.26 * dive + 0.20 * compress;
						world.q[i] = turnTimes(world.q[i], turnTimes(turnAbout([1, 0, 0], look), turnAbout([0, 1, 0], -swingX * 0.35)));
					}
				}
				if (base.name === 'sorry') {
					// On a rough shift Wonton sways dizzily, droops his ears and drops his jaw into a sheepish stunned look.
					const dizzy = base.t * 2.2;
					if (i === named.spine) world.q[i] = turnTimes(world.q[i], turnAbout([0, 1, 0], 0.12 * Math.sin(dizzy)));
					if (i === named.head) {
						const wobble = turnTimes(turnAbout([0, 1, 0], 0.20 * Math.sin(dizzy)), turnAbout([1, 0, 0], 0.16 + 0.06 * Math.cos(dizzy)));
						world.q[i] = turnTimes(world.q[i], wobble);
					}
					if (i === named.jaw) world.q[i] = turnTimes(world.q[i], turnAbout([1, 0, 0], 0.24 + 0.05 * Math.sin(dizzy * 1.5)));
					if (i === named.earL1) world.q[i] = turnTimes(world.q[i], turnAbout([0, 1, 0], -0.62 - 0.10 * Math.sin(dizzy)));
					if (i === named.earR1) world.q[i] = turnTimes(world.q[i], turnAbout([0, 1, 0], 0.62 + 0.10 * Math.sin(dizzy)));
					if (i === named.earL2) world.q[i] = turnTimes(world.q[i], turnAbout([0, 1, 0], -0.40));
					if (i === named.earR2) world.q[i] = turnTimes(world.q[i], turnAbout([0, 1, 0], 0.40));
				}
				if (i === named.pack) {
					world.q[i] = turnTimes(give(-0.35), world.q[i]);
					world.x[i] = plus(world.x[i], [0, 0, load.at + 0.032 * lifted + 0.025 * tug]);
				}
				const swinging = swingOf.get(i);
				if (swinging) swing(dt, body, ...swinging);
				let s = pose.s[i];
				if (base.name === 'sorry') {
					if (i === named.happyL || i === named.happyR) s = 0;
					else if (i === named.eyeL) s = 0.72;
					else if (i === named.eyeR) s = 1.05;
				}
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
	// tuck: how far the other arm is out in a throw.
	function balance(arm, dt, calm, tuck, airPose) {
		const { side, shoulder, elbow, wrist, aLen, bLen } = arm;
		const up = world.q[shoulder];
		const fore = turnTimes(up, pose.q[elbow]);
		const a = turned(up, rest[elbow]);
		const b = turned(fore, rest[wrist]);
		const chest = world.q[named.chest];
		const sign = side === 'L' ? -1 : 1;
		const riding = base.name === 'ride' ? (baseFade ? 1 - baseFade.left / 0.25 : 1) : 0;
		const ride = riding * calm;
		let whole = plus(plus(a, b), sway.at, 0.12 * ride);
		let goalFlex = arm.flex;
		// Riding, he holds his arms, as anyone does who keeps his balance: his chest works beneath them. They move when he does something, and then at once.
		const board = world.q[named.root], back = inverse(board);
		const now = [...unit(turned(back, whole)), ...unit(turned(back, a)), arm.flex];
		arm.hold ??= now;
		const firm = 0.7 * riding * arm.holding; // the rest is what his body does to them: arms quite still would be a coat hanger's
		const steer = layers.some((layer) => steering(layer.name)) ? 0 : 1;
		arm.hold = arm.hold.map((v, i) => v + (now[i] - v) * Math.min(1, dt * HOLD * firm * steer));
		const carve = bank.at[0] * sign;
		if (firm) {
			const span = Math.hypot(...whole);
			whole = plus(whole, plus(turned(board, unit(arm.hold.slice(0, 3))).map((v) => v * span), whole, -1), firm);
			goalFlex += (arm.hold[6] + (carve > 0 ? 0.35 : 0.65) * carve - goalFlex) * firm;
		}
		let poleGuide = null;
		let poleMix = 0;
		const [lead, unfold, whip] = arm.throwing;
		if (tuck > 0) {
			// The other arm pulls back, elbow first, as the throwing arm goes out: no throw without its counterweight.
			const waist = turned(chest, unit([sign * 0.62, -0.10, -0.74]));
			const span = Math.hypot(...whole) || aLen + bLen;
			whole = plus(whole, plus(waist.map((v) => v * span), whole, -1), 0.6 * tuck);
			goalFlex += (1.34 - goalFlex) * 0.6 * tuck;
		}
		if (lead > 0) {
			// The throwing arm goes out past the bag, so that it shows from behind, and stays below his cheek.
			const out = turned(world.q[named.root], [
				sign * 0.96,
				0.02 - 0.12 * whip,
				0.07 + LIFT * unfold,
			]);
			const span = Math.hypot(...whole) || aLen + bLen;
			const target = unit(out).map((v) => v * span);
			whole = plus(whole, plus(target, whole, -1), lead);
			// Open the elbow smoothly as it follows the shoulder lead, keeping a natural athletic bend.
			goalFlex += (0.43 - goalFlex) * unfold;
			poleGuide = turned(world.q[named.root], [sign * 0.20, -0.52, -0.83]);
			poleMix = 0.65 * lead;
		} else if (airPose.dive > 0.01) {
			// Meteor dive: both arms reach compactly down-forward to hug the tucked nose-down board.
			const aim = turned(chest, unit([sign * 0.60, 0.50, -0.62]));
			const span = Math.hypot(...whole) || aLen + bLen;
			whole = plus(whole, plus(aim.map((v) => v * span), whole, -1), airPose.dive);
			goalFlex += (1.13 + 0.06 * sign - goalFlex) * airPose.dive;
			poleGuide = turned(chest, [sign * 0.72, -0.45, -0.52]);
			poleMix = 0.7 * airPose.dive;
		} else if (airPose.lifted > 0.01) {
			// Carried by the owls he plays the plane: arms out like wings, a little down and back, and they tip as he swings.
			// Never both alike: the left one leads, the right one is behind and higher, and the wind lifts one after the other.
			const wind = Math.sin(airPose.t * 11 - 0.5 * sign);
			const tip = -0.20 * sign * Math.sin(airPose.t * 3.1) + 0.02 * wind;
			// Before that he holds on to his straps, and is hauled up faster than his arms can follow.
			const after = (t, from, long) => ease(clamp((t - from) / long, 0, 1));
			const hold = 1 - after(airPose.t, 0.18, 0.16), drag = after(airPose.t, 0.18, 0.16) * (1 - after(airPose.hauled, 0.22, 0.42));
			const mix = (glide, held, dragged) => glide + (held - glide) * hold + (dragged - glide) * drag;
			const aim = turned(world.q[named.root], unit([sign * mix(0.86, 0.50, 0.46), mix(0.12 - 0.14 * sign, 0.52, -0.16), mix(-0.20 + 0.06 * sign + tip, -0.40, -0.88)]));
			const span = Math.hypot(...whole) || aLen + bLen;
			whole = plus(whole, plus(aim.map((v) => v * span), whole, -1), airPose.lifted);
			goalFlex += (mix(1.00 + 0.07 * sign + 0.03 * wind, 1.85, 0.72) - goalFlex) * airPose.lifted;
			poleGuide = turned(world.q[named.root], [sign * 0.10, -0.80, -0.35]);
			poleMix = 0.7 * airPose.lifted;
		} else if (airPose.compress > 0.05) {
			// Heavy landing squat: arms brace low and compact to absorb the board smash before rebounding.
			const share = Math.min(1, airPose.compress);
			const aim = turned(chest, unit([sign * 0.62, 0.22 - 0.16 * sign, -0.70]));
			const span = Math.hypot(...whole) || aLen + bLen;
			whole = plus(whole, plus(aim.map((v) => v * span), whole, -1), share);
			goalFlex += (1.08 + 0.10 * sign - goalFlex) * share;
			poleGuide = turned(chest, [sign * 0.55, -0.62, -0.56]);
			poleMix = 0.6 * share;
		} else if (base.name === 'sorry') {
			// Asymmetric low-score pose: right paw reaches up beside his dizzy temple below the tilted box, left arm droops.
			const sorryShare = baseFade?.name === 'ride' ? ease(1 - baseFade.left / 0.25) : 1;
			const dizzy = base.t * 2.2;
			const aim = side === 'R'
				? [0.66 + 0.04 * Math.sin(dizzy), 0.26, 0.88 + 0.05 * Math.cos(dizzy)]
				: [-0.26 - 0.04 * Math.sin(dizzy), 0.10, -0.95];
			const target = turned(chest, unit(aim));
			const span = Math.hypot(...whole) || aLen + bLen;
			whole = plus(whole, plus(target.map((v) => v * span), whole, -1), sorryShare);
			goalFlex += ((side === 'R' ? 1.38 : 0.54) - goalFlex) * sorryShare;
			poleGuide = turned(chest, side === 'R' ? [0.84, 0.12, -0.52] : [-0.52, -0.68, -0.50]);
			poleMix = 0.75 * sorryShare;
		}
		const pull = EASY + (PROMPT - EASY) * Math.max(arm.prompt, 1 - riding);
		const tipped = turnAbout(turned(board, [0, 1, 0]), (bank.at[0] * (carve > 0 ? 0.5 : 1) - sign * bank.at[1]) * ride * Math.max(arm.cruise, airPose.lifted) * (1 - Math.max(lead, tuck)));
		const line = turned(tipped, steady(arm, 0, whole, pull, dt));
		arm.bend ??= { at: [goalFlex], v: [0] };
		follow(arm.bend, [goalFlex], pull, dt);
		const flex = clamp(arm.bend.at[0], 0.4, 2.4);
		const reach = Math.sqrt(aLen ** 2 + bLen ** 2 + 2 * aLen * bLen * Math.cos(flex));
		const along = (aLen ** 2 - bLen ** 2 + reach ** 2) / (2 * reach);
		const height = Math.sqrt(Math.max(0, aLen ** 2 - along ** 2));
		const plane = (v) => plus(v, line, -dot(v, line));
		let pole = plane(plus(a, plus(turned(board, unit(arm.hold.slice(3, 6))).map((v) => v * aLen), a, -1), firm));
		// Near full extension the plane is ill-defined. Retain the previous bend in chest space.
		const support = arm.pole ?? [sign * 0.4, -0.65, -0.75];
		const supportWeight = Math.max(0, 0.42 * aLen - Math.hypot(...pole));
		pole = plane(steady(arm, 1, plus(pole, plane(turned(chest, support)), supportWeight), pull, dt));
		if (poleGuide && poleMix > 0) pole = plus(unit(pole), unit(plane(poleGuide)), poleMix);
		// Fold the forearm forward by opening the elbow out, keeping the wrist in place.
		if (ride && arm.cruise && !lead && !tuck) {
			const out = turned(world.q[named.root], [sign, 0, 0]);
			const wide = ((reach - along) * dot(line, out) - height * dot(unit(pole), out)) / bLen;
			const excess = clamp((wide - 0.56) * 1.9, 0, 0.55);
			pole = plus(unit(pole), plane(out), excess * ride * arm.cruise);
		}
		// Keep the elbow on a continuous arc around the shoulder-to-wrist line.
		// This turns the hinge without delaying the paw or changing its target.
		if (arm.pole) {
			const previous = unit(plane(turned(chest, arm.pole)));
			const angle = Math.atan2(dot(line, cross(previous, pole)), dot(previous, pole));
			const limit = 21 * dt;
			if (Math.abs(angle) > limit) pole = turned(turnAbout(line, Math.sign(angle) * limit), previous);
		}
		arm.pole = turned(inverse(chest), unit(pole));
		const joint = plus(line.map((v) => v * along), unit(pole), height);
		const lower = plus(line.map((v) => v * reach), joint, -1);
		const upperQ = turnTimes(turnBetween(unit(a), unit(joint)), up);
		const lowerQ = turnTimes(turnBetween(unit(b), unit(lower)), fore);
		const sleeve = turnTimes(turnAbout(unit(joint), unwrung(arm, upperQ, unit(joint), pole, dt)), upperQ);
		// An elbow only bends. Whatever turn is left happens at the wrist, inside the cuff, where nobody sees it.
		const hinge = turnTimes(turnBetween(turned(sleeve, unit(rest[wrist])), unit(lower)), sleeve);
		world.q[shoulder] = sleeve;
		pose.q[elbow] = turnTimes(inverse(sleeve), hinge);
		pose.q[wrist] = turnTimes(inverse(hinge), turnTimes(lowerQ, pose.q[wrist]));
	}

	/** By how much an upper arm has to turn about itself, so that the back of its elbow is where it bends and its sleeve is not wrung. */
	function unwrung(arm, lay, along, pole, dt) {
		const flat = (v) => unit(plus(v, along, -dot(v, along)));
		const back = flat(turned(lay, [0, -1, 0])), bent = flat(pole);
		const toElbow = Math.atan2(dot(along, cross(back, bent)), dot(back, bent));
		const seen = turnTimes(inverse(world.q[named['clav' + arm.side]]), turnTimes(turnAbout(along, toElbow), lay));
		let wrung = 2 * Math.atan2(dot(seen, unit(rest[arm.elbow])), seen[3]);
		// Half a turn to the left and half a turn to the right are one place: stay on the side he came from.
		const near = arm.wrung ?? 0;
		wrung -= 2 * Math.PI * Math.round((wrung - near) / (2 * Math.PI));
		if (Math.abs(wrung) > 1.35 * Math.PI) wrung -= Math.sign(wrung) * 2 * Math.PI;
		arm.wrung = wrung;
		const over = Math.max(0, Math.abs(wrung) - WRING);
		const goal = wrung - Math.sign(wrung) * over * (1 - WRUNG);
		arm.worn = goal + clamp((arm.worn ?? goal) - goal, -Math.PI, Math.PI) * Math.max(0, 1 - (UNWIND * dt) / Math.max(1e-6, Math.abs((arm.worn ?? goal) - goal)));
		return toElbow + arm.worn - wrung;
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

	// When riding, carry the paw just outside the silhouette of the bag.
	function carry(arm, riding, dt) {
		const { shoulder, elbow, wrist, side } = arm;
		const sign = side === 'L' ? -1 : 1;
		const middle = named['middle' + side];
		const { chest, pack } = named;
		const turn = turnTimes(give(-0.35), turnTimes(world.q[chest], pose.q[pack]));
		const center = plus(plus(world.x[chest], turned(world.q[chest], rest[pack])), turned(turn, plus(bag.at, bones[pack].at, -1)));
		const out = [sign, 0, 0];
		const axis = turned(inverse(turn), out);
		const edge = sign * center[0] + dot(axis.map(Math.abs), bag.half);
		for (const i of [elbow, wrist, middle]) hang(world, i);
		const paw = plus(world.x[middle], world.x[shoulder], -1);
		const length = Math.hypot(...paw);
		const angle = (x) => Math.asin(clamp(x / length, -1, 1));
		const need = angle(edge - sign * world.x[shoulder][0] - 0.014) - angle(sign * paw[0]);
		const want = clamp(need, 0, 0.23) * riding;
		arm.clear += clamp(want - arm.clear, -dt * 3, dt * 4);
		if (arm.clear) world.q[shoulder] = turnTimes(turnAbout(unit(cross(paw, out)), arm.clear), world.q[shoulder]);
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
		follow(bank, [base.name === 'ride' ? BANK * Math.tanh(speed[0] / BANK_SPEED) : 0, 0], BANK_PULL, dt);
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
