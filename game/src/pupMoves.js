// How Wonton moves: clips from Blender are layered, his body follows on springs, ears, tail and scarf fly.
import { dot, evened, plus, turnAbout, turnBetween, turnTimes, turned, unit, writeRows } from './matrix.js';

const TRICKS = ['swap', 'grab', 'swap', 'spin', 'swap', 'shuffle'];
/** For fun. Left-handed clips have names ending in '. */
const PLAY = ['push', 'swap', 'surf'];
const THANKS = ['deliver', 'twirl'];
/** Showing off: the higher number wins. */
const SHOW = { push: 0.5, surf: 0.5, swap: 0.5, whewL: 1, whewR: 1, deliver: 2, twirl: 2, howl: 3 };
const PASSED = 0.37;
const PATIENCE = 0.45;
const ROOM = 0.02;
/** His hips lag behind the board: how much, and how far at most. */
const INERTIA = [0.16, 0, 0.2];
const GIVE = [0.09, 0.05, 0.12];

/** Which sign of the same rotation is nearer? */
const sameSide = (a, b) => (dot(a, b) + a[3] * b[3] < 0 ? -1 : 1);

export function createPupMoves(skeleton, moves) {
	const { bones, curl, cloth: scarfCloth } = skeleton;
	const { fps, clips, moving, scaled, loose, swinging, tips, face } = moves.info;
	const { turns, places, scales } = moves.arrays;
	const count = bones.length;
	const named = Object.fromEntries(bones.map((bone, i) => [bone.name, i]));
	const rest = bones.map((bone) => (bone.parent < 0 ? bone.at : plus(bone.at, bones[bone.parent].at, -1)));

	const pose = { q: bones.map(() => [0, 0, 0, 1]), x: bones.map((_, i) => [...rest[i]]), s: bones.map(() => 1) };
	Object.assign(pose.x, { handL: [0, 0, 0], handR: [0, 0, 0] });
	const world = { q: bones.map(() => [0, 0, 0, 1]), x: bones.map(() => [0, 0, 0]) };
	/** Where the clips alone would have him: his feet stay there. */
	const still = { q: [], x: [] };
	const springs = loose.map((pull, bone) => ({ pull, bone, q: null, v: [0, 0, 0, 0] })).filter(({ pull }) => pull);
	const legs = ['L', 'R'].map((side) => [`leg${side}1`, `leg${side}2`, `foot${side}`].map((name) => named[name]));
	const sway = { at: [0, 0, 0], v: [0, 0, 0], was: null, speed: null };
	const matrices = new Float32Array(count * 12);
	const swings = swinging.map(([chain, stiffness, damping, wind, weight]) => ({
		stiffness, damping, wind, weight,
		links: chain.map((name, i) => {
			const bone = named[name];
			const next = chain[i + 1] ? named[chain[i + 1]] : null;
			const tip = next !== null ? rest[next] : rest[bone].map((v) => v * 0.9);
			return { bone, tip, at: null, speed: [0, 0, 0] };
		}),
	}));

	const tail = swings[2].links;
	const isScarf = bones.map(({ name }) => name.startsWith('scarf'));
	const order = bones.map((_, i) => i).sort((a, b) => isScarf[a] - isScarf[b]);

	let base = { name: 'title', t: 0 };
	let baseFade = null;
	let layers = [];
	let trick = 0;
	let thanks = 0;
	let fun = 0;
	let rested = 0;
	let hand = '';
	let next = null;
	let heat = 0;
	let pace = 0;
	let facing = 0;
	/** A spin takes tail and scarf along, clear of his arm. */
	let whirl;
	let spun = 0;
	let away = [0, 0, 0, 1];
	let from;
	let axis;

	function lay(name, t, share) {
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
			pose.q[i] = evened(q.map((v, n) => v + (to[n] * side - v) * share));
		}
		moving.forEach((bone, m) => {
			for (let i = 0; i < 3; i++) {
				const from = places[(a * moving.length + m) * 3 + i];
				const value = from + (places[(b * moving.length + m) * 3 + i] - from) * k;
				pose.x[bone][i] += (value - pose.x[bone][i]) * share;
			}
		});
		scaled.forEach((bone, m) => {
			if (share > 0.5) pose.s[bone] = scales[a * scaled.length + m];
		});
	}

	function play(name, { enter = 0.05, leave = 0.14, speed = 1, asked = false } = {}) {
		if (layers.length > 3) stop(layers.shift());
		layers.push({ name, clip: name + hand, t: 0, enter, leave, speed, asked });
		rested = 0;
	}

	/** What the player asked for shows at once. */
	function act(name, options) {
		next = null;
		const leaning = name === 'left' || name === 'right';
		for (const layer of layers) {
			if (layer.cut || !(isShow(layer) || (layer.name === 'swap' && !leaning))) continue;
			stop(layer, 0.1);
			if (layer.name === 'howl' && layer.t < 0.4) next = { name: 'howl', wait: 1.2 };
		}
		const busy = layers.some((layer) => (layer.name === 'slide' || TRICKS.includes(layer.name)) && clips[layer.name].seconds - layer.t > 0.16);
		if (busy && leaning) return;
		play(name, { ...options, asked: true });
	}

	const isShow = (layer) => SHOW[layer.name] && !layer.asked;

	/** Fades an act out. A swap cut short may still count. */
	function stop(layer, seconds) {
		layer.cut ??= seconds;
		if (layer.t > PASSED) changeHands(layer);
	}

	function changeHands(layer) {
		if (layer.done || layer.name !== 'swap') return;
		layer.done = true;
		hand = hand ? '' : "'";
	}

	function showOff(name) {
		const rank = SHOW[name];
		const current = layers.find((layer) => isShow(layer) && !layer.cut);
		if (rank < Math.max(next ? SHOW[next.name] : 0, current ? SHOW[current.name] : 0)) return;
		next = { name, wait: PATIENCE };
	}

	function takeTurn(dt) {
		if (!next) return;
		next.wait -= dt;
		if (layers.some((layer) => !isShow(layer) && clips[layer.name].seconds - layer.t > 0.2)) {
			if (next.wait <= 0) next = null;
			return;
		}
		for (const layer of layers) if (isShow(layer) || layer.name === 'swap') stop(layer, 0.12);
		play(next.name, { enter: 0.09, leave: 0.16 });
		next = null;
	}

	return {
		matrices,
		get tray() {
			return { at: world.x[named.tray], turn: world.q[named.tray], shown: pose.s[named.tray] > 0.5 };
		},
		get board() {
			return { at: world.x[named.board], turn: world.q[named.board] };
		},

		settle(name) {
			layers = [];
			hand = '';
			next = null;
			heat = 0;
			base = { name, t: 0 };
			baseFade = null;
			for (const swing of swings) for (const link of swing.links) link.at = link.side = null;
			for (const spring of springs) spring.q = null;
			sway.was = null;
		},

		react(event) {
			if (event.type === 'swerve') act(event.side < 0 ? 'left' : 'right', { enter: 0.08, leave: 0.12 });
			else if (event.type === 'jump') act(event.ramp ? 'spin' : TRICKS[trick++ % TRICKS.length], { enter: 0.05, leave: 0.12 });
			else if (event.type === 'slide') act('slide', { enter: 0.05, leave: 0.12 });
			else if (event.type === 'crash') act('crash', { enter: 0.03, leave: 0.18 });
			else if (event.type === 'deliver') showOff(event.full ? 'howl' : THANKS[thanks++ % THANKS.length]);
			else if (event.type === 'turbo') showOff('howl');
			else if (event.type === 'close') showOff(event.side < 0 ? 'whewL' : 'whewR');
			else if (event.type === 'catch') sway.v[2] -= 0.55;
			else if (event.type === 'smash') sway.v[1] -= 1.1;
		},

		/**
		 * body: { x, z, turn (quaternion), speed (m/s), pace 0..1, hot (a full combo), clear (nothing to dodge soon), loop }
		 */
		step(dt, body) {
			if (body.loop !== base.name) {
				baseFade = { ...base, name: base.name + hand, left: 0.25 };
				base = { name: body.loop, t: 0 };
			}
			rested = body.clear && !layers.length && !next ? rested + dt : 0;
			if (rested > 0.3) play(PLAY[fun++ % PLAY.length], { enter: 0.12, leave: 0.16 });
			base.t += dt;
			pace += (body.pace - pace) * Math.min(1, dt * 3);
			lay(base.name + hand, base.t, 1);
			if (base.name === 'ride' && pace > 0.01) lay('fast' + hand, base.t, pace);
			heat += ((body.hot ? 1 : 0) - heat) * Math.min(1, dt * 5);
			if (base.name === 'ride' && heat > 0.01) lay('hot' + hand, base.t, heat);
			if (baseFade) {
				baseFade.left -= dt;
				baseFade.t += dt;
				if (baseFade.left > 0) lay(baseFade.name, baseFade.t, baseFade.left / 0.25);
				else baseFade = null;
			}
			takeTurn(dt);
			for (const layer of layers) {
				layer.t += dt * layer.speed;
				const left = clips[layer.name].seconds - layer.t;
				const given = layer.cut === undefined ? 1 : Math.max(0, 1 - (layer.gone = (layer.gone ?? 0) + dt) / layer.cut);
				const share = Math.min(1, layer.t / layer.enter, Math.max(0, left / layer.leave)) * given;
				if (left < layer.leave) changeHands(layer);
				if (share > 0) lay(layer.clip, layer.t, share * share * (3 - 2 * share));
			}
			layers = layers.filter((layer) => layer.t < clips[layer.name].seconds && !(layer.gone >= layer.cut));

			bones.forEach((_, i) => hang(still, i, body));
			loosen(dt, body);
			const was = facing;
			const spins = layers.some(({ name }) => name === 'spin');
			facing = spins ? 2 * Math.atan2(...pose.q[named.root].slice(2)) : 0;
			[from, axis] = [spins && axis ? axis : still.x[named.root], still.x[named.root]];
			spun = spins ? 0.6 : spun - dt;
			whirl = turnAbout([0, 0, 1], Math.sin(facing - was) * 0.9);
			const swingOf = new Map(swings.flatMap((swing) => swing.links.map((link) => [link.bone, [swing, link]])));
			for (const i of order) {
				const leg = legs.find((bonesOf) => bonesOf.includes(i));
				if (!leg) hang(world, i, body);
				else if (i === leg[0]) bend(leg);
				if (i === named[hand ? 'armR1' : 'armL1']) spare(i, hand ? 'R' : 'L', dt);
				if (i === named.hips) world.x[i] = plus(world.x[i], sway.at);
				if (i === named.spine) world.q[i] = turnTimes(give(1), world.q[i]);
				if (i === named.head) world.q[i] = turnTimes(give(-0.6), world.q[i]);
				if (i === named.tray) {
					for (const hand of ['handL', 'handR']) {
						const up = plus(pose.x[i], pose.x[hand], -1);
						const near = Math.min(1, (0.3 - Math.hypot(...up)) * 20);
						const held = plus(world.x[named[hand]], turned(world.q[named.root], up));
						if (near > 0) world.x[i] = plus(world.x[i], plus(held, world.x[i], -1), near);
					}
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

	/** Mixed clips can take his free paw through his cheek: the arm swings clear. */
	function spare(arm, side, dt) {
		const skull = world.q[named.head];
		const lay = world.q[arm];
		const eased = (to, rate) => evened(away.map((v, i) => to[i] + (v - to[i]) * Math.exp(-dt * rate)));
		let turn = eased([0, 0, 0, 1], 10);
		world.q[arm] = turnTimes(turn, lay);
		const s = hand ? 1 : -1;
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
		away = eased(turn, 80);
		world.q[arm] = turnTimes(away, lay);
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
				sway.v[i] -= (sway.at[i] * 330 + sway.v[i] * 17) * h;
				sway.at[i] = Math.max(-GIVE[i], Math.min(GIVE[i] * (i > 1 ? 0.3 : 1), sway.at[i] + sway.v[i] * h));
			}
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

	function onBone(i, at) {
		return plus(world.x[i], turned(world.q[i], plus(at, bones[i].at, -1)));
	}

	function overTail(link, want, long) {
		const head = world.x[link.bone];
		const balls = curl.map(([along, y, z, thick]) => {
			const t = Math.max(0, Math.min(3, along - 0.5));
			const i = Math.min(2, Math.floor(t));
			const [a, b] = [tail[i], tail[i + 1]].map(({ bone }) => onBone(bone, [0, y, z]));
			return [a.map((v, k) => v + (b[k] - v) * (t - i)), thick + ROOM, 0.08];
		});
		balls.push([onBone(named.head, [0, 0.04, 1.42]), 0.38 + ROOM, 0]);
		for (const z of [0.92, 0.8]) balls.push([onBone(named.chest, [0, 0.02, z]), 0.2 + ROOM, 0]);
		const cloth = scarfCloth[order.indexOf(link.bone) - order.length + scarfCloth.length];
		const before = [...link.at];
		if (link.side) link.at = plus(link.at, link.side, 0.8);
		for (let n = 0; n < 16; n++) {
			const got = unit(plus(link.at, head, -1));
			const turn = turnTimes(turnBetween(want, got), world.q[link.bone]);
			let worst = 0.001;
			let push = null;
			for (const point of cloth) {
				const arm = turned(turn, plus(point, bones[link.bone].at, -1));
				for (const [ball, room, lift] of balls) {
					const apart = arm.map((v, i) => v + head[i] - ball[i]);
					const deep = room - Math.hypot(...apart);
					if (deep <= worst) continue;
					worst = deep;
					apart[2] += lift;
					const way = unit(apart);
					const along = dot(way, got);
					const reach = Math.max(0.3, Math.hypot(...arm) / long);
					push = way.map((v, i) => ((v - along * got[i]) * deep) / reach / Math.max(0.4, 1 - along * along));
				}
			}
			if (!push) break;
			link.at = plus(link.at, push);
		}
		const last = link.side ?? [0, 0, 0];
		const change = link.at.map((v, i) => v - before[i] - last[i]);
		const slow = Math.min(1, 0.12 / (Math.hypot(...change) || 1));
		const moved = plus(last, change, slow);
		link.at = plus(before, moved);
		link.side = moved;
		const far = Math.hypot(...moved);
		if (far < 0.001) return;
		const into = dot(moved, link.speed) / far;
		if (into < 0) link.speed = plus(link.speed, moved, -into / far);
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
		const scarf = isScarf[link.bone];
		if (scarf || tail.includes(link)) keepOff(link.at, scarf ? 0.36 : 0.43);
		if (tail.includes(link) && spun > 0 && Math.abs(facing) < 0.3) link.at[1] += Math.min(0, world.x[named.hips][1] - 0.1 - link.at[1]) * 0.5;
		const want = unit(arm);
		if (scarf) overTail(link, want, long);
		let got = unit(plus(link.at, head, -1));
		const off = 1 - dot(want, got);
		const most = scarf ? 1.3 : 0.45;
		if (off > most) got = unit(got.map((v, i) => want[i] + (v - want[i]) * Math.sqrt(most / off)));
		link.at = plus(head, got, long);
		world.q[link.bone] = turnTimes(turnBetween(want, got), world.q[link.bone]);
	}
}
