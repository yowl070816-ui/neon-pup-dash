// What stands along the street this frame: shops, towers, hazards, boxes and their light on the road.
import { LANE_WIDTH } from './run.js';
import { BOARD, DANGER, DOOR, RUSH, SNACK } from './palette.js';
import { turnAbout, turnTimes, turned, writeRows } from './matrix.js';

const PLOT = 10;
const WALL = 6.2;
const FAR = 128;
export const SHOP_KINDS = 6;
export const STANDING = ['box', 'low', 'high', 'truck', 'drop', 'cart', 'scooter', 'drone', 'beam', 'boom', 'post', 'ramp'];
const HINGE = [4.22, 0, 1.54];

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
		this.data.set([a[0], a[1], a[2], aw, b[0], b[1], b[2], bw], at + 12);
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

export function hash(a, b = 0) {
	let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263);
	h = Math.imul(h ^ (h >>> 13), 1274126177);
	return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * How a hazard stands now. The rules only know where it will be when the pup gets there: a scooter
 * outruns the street and may change lanes, a drone hovers, and a barrier is still coming down.
 */
function stance({ kind, lane, from = lane, at }, x, y, time) {
	if (kind === 'scooter') {
		const t = Math.max(0, Math.min(1, (y - 17) / 13));
		const beside = (from - lane) * LANE_WIDTH;
		return [turnAbout([0, 1, 0], beside * t * (1 - t) * 0.8), [x + beside * t * t * (3 - 2 * t), y + Math.min(24, Math.max(0, y)) * 0.35, Math.min(1, t * 3) * 1.7 + Math.sin(time * 5 + at) * 0.04]];
	}
	if (kind === 'drone') {
		const sway = Math.sin(time * 2.2 + at);
		return [turnAbout([0, 1, 0], sway * 0.07), [x + sway * 0.05, y, 0.08 + Math.sin(time * 4.1 + at) * 0.05]];
	}
	if (kind === 'boom') return [turnAbout([0, 1, 0], 0.72 * Math.max(0, Math.min(1, (y - 15) / 26))), [HINGE[0], y, HINGE[2]]];
	return [STILL, [x, y, 0]];
}

function shopAt(plot, side) {
	const order = [0, 3, 1, 4, 2, 5];
	const shift = Math.floor(hash(Math.floor(plot / 6), side) * 2) * 2;
	return order[(((plot + shift + (side > 0 ? 3 : 0)) % 6) + 6) % 6];
}

const STILL = [0, 0, 0, 1];

export function createStreet() {
	const shops = Array.from({ length: SHOP_KINDS }, () => new Instances(8));
	const pools = Array.from({ length: SHOP_KINDS }, () => new Instances(8));
	const things = Object.fromEntries([...STANDING, 'lanterns', 'airship', 'gate', 'name0', 'name1', 'name2', 'name3', 'name4'].map((kind) => [kind, new Instances(16)]));
	const towers = new Instances(64);
	const lamps = new Instances(48);

	function glowOnRoad(x, y, wide, long, color, power) {
		lamps.loose([x, y, wide, long], [0, 0, 0, 0], color, power);
	}

	return {
		shops, pools, things, towers, lamps, glowOnRoad,

		lay({ look, distance, time, sprint, airship, gates }) {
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
					shops[kind].tint(at, a, loose, b, 0);
					const pool = pools[kind].next();
					pools[kind].data.set([side * 1.2, y + PLOT / 2, side * 5, side * 15], pool);
					pools[kind].tint(pool, a, loose, b, 0);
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
			if (airship) {
				const drift = ((time * 1.1) % 150) - 75;
				things.airship.place(STILL, [-drift, 118, 44 + Math.sin(time * 0.4)], 1.5, look.signs[0], 1, look.trims[0]);
			}
			if (sprint) glowOnRoad(0, 40, 5, 60, SNACK, 0.22);
		},

		layRun(run, time, hits) {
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
				if (thing.kind === 'drop') {
					const cheer = thing.taken ? 1 + Math.min(1.6, Math.max(0, -y * 0.2)) : 1 + 0.12 * Math.sin(time * 7);
					things.drop.place(STILL, [x, y, 0], 1, DOOR, cheer);
					glowOnRoad(x, y - 0.6, 3.2, 4.6, DOOR, 1.5 * cheer);
					continue;
				}
				if (thing.kind === 'ramp') {
					things.ramp.place(STILL, [x, y, 0], 1, BOARD, 0.8 + 0.3 * Math.sin(time * 9 - y * 0.4), [0.5, 0.9, 1]);
					glowOnRoad(x, y - 1.6, 2.2, 3.4, BOARD, 1.6);
					continue;
				}
				const hit = hits.get(thing);
				if (hit !== undefined && !thing.wide) {
					const t = time - hit.time;
					if (t > 1.1) continue;
					const heavy = !thing.way;
					const turn = turnTimes(turnAbout([1, 0, 0], -t * (heavy ? 1.3 : 6)), turnAbout([0, 1, 0], hit.side * t * (heavy ? 1.6 : 5)));
					const middle = heavy ? 3 : 0.7;
					const about = turned(turn, [0, middle, middle * 0.5]);
					things[thing.kind].place(turn, [x + hit.side * t * (heavy ? 12 : 8) - about[0], hit.ahead + t * (heavy ? 20 : 13) + middle - about[1], t * (heavy ? 13 : 10) - 9 * t * t + middle * 0.5 - about[2] + 0.2], 1, DANGER, 1);
					continue;
				}
				const beat = hit ? 0.12 : 1.15 + 0.45 * Math.max(0, Math.sin(time * 8 + thing.at));
				const [turn, at] = stance(thing, x, y, time);
				things[thing.kind].place(turn, at, thing.kind === 'scooter' ? 1.12 : 1, DANGER, beat);
				if (thing.kind === 'boom') things.post.place(STILL, [0, y, 0], 1, DANGER, beat);
				glowOnRoad(at[0] * (thing.wide ? 0 : 1), at[1] - (thing.way ? 0.3 : 1), thing.wide ? 5.5 : 2, thing.way ? 2.4 : 3.2, DANGER, 1.15 * beat);
			}
		},

		layBoxes(boxes) {
			for (const { at, turn, size, heat = 1 } of boxes) things.box.place(turn, at, size, SNACK, heat);
		},
	};
}
