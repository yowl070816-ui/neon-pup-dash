// Small things that fly for a moment: sparks, puffs, rain, loose boxes and words.
import { turnAbout } from './gl.js';
import { drawText, textWidth } from './neonText.js';

const MOST = 420;
export const SPARK = 0;
export const PUFF = 1;
export const STREAK = 3;
export const AIM_FRAME = 9;
const MOON = 10;
const STAR = 11;
const LEAF = 12;
const PIXEL = 13;
const ENVELOPE = 14;
const PEARL = 15;
const WHITE = [1, 1, 1];
const WARM_WHITE = [1, 0.97, 0.89];
const LILAC = [0.8, 0.7, 1];

export function createSparks() {
	return { bits: [], words: [], boxes: [], trail: [], arcs: [], seed: 1 };
}

/** Deterministic unit float [0, 1) keyed off the spark counter so visual bursts reproduce identically across runs. */
function unit(sparks) {
	sparks.seed = (sparks.seed + 1) | 0;
	let h = Math.imul(sparks.seed ^ 0x9e3779b9, 0x85ebca6b);
	h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
	return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function add(sparks, bit) {
	if (sparks.bits.length < MOST) sparks.bits.push({ age: 0, life: 0.6, size: 0.05, grow: 0, gravity: 0, drag: 0, streak: 0.03, kind: SPARK, power: 3, vx: 0, vy: 0, vz: 0, ...bit });
}

const FEATHER = [0.27, 1, 0.67];

/** A broken octagon drawn flat on the pavement. Each dash expands from the same centre. */
function shock(sparks, run, hit, many) {
	const reach = hit ? 2.6 + Math.min(4, many) * 0.27 : 1.9;
	const life = hit ? 0.38 : 0.28;
	for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
		const path = [[0.26, 1], [0.66, 1], [1, 0.62], [1, 0.13]];
		for (let i = 1; i < path.length; i++) {
			const [a, b] = path[i - 1], [c, d] = path[i];
			const edge = { x: run.x, a: sx * a, b: sy * b, dx: sx * (c - a), dy: sy * (d - b), reach };
			add(sparks, { edge, x: run.x + edge.a * 0.6, y: 0.55 + edge.b, z: 0.075, kind: STREAK,
				life, size: hit ? 0.085 : 0.062, color: i === 2 ? WHITE : FEATHER, power: hit ? 3.2 : 2.2, streak: 1 });
		}
	}
	const count = hit ? 20 + 3 * Math.min(4, many) : 14;
	for (let i = 0; i < count; i++) {
		const side = i % 2 ? 1 : -1;
		const spread = Math.sin(i * 2.4);
		add(sparks, {
			x: run.x + side * 0.54, y: 0.4 + spread, z: 0.12, kind: STREAK, life: life + 0.09 * spread,
			vx: side * (hit ? 6 + i % 6 : 1.6), vy: run.speed * 0.48 + spread * 5, vz: hit ? 1.3 + i % 4 : 5 + i % 5,
			gravity: hit ? 19 : 6, streak: 0.022, size: 0.034, grow: -0.05, power: 3.1, color: i % 3 ? FEATHER : WHITE,
		});
	}
}

export function liftOff(sparks, run) {
	shock(sparks, run, false, 0);
}

export function strikeGround(sparks, run, many) {
	shock(sparks, run, true, many);
}

export function burst(sparks, [x, y, z], count, color, power = 5, options = {}) {
	for (let i = 0; i < count; i++) {
		const turn = unit(sparks) * Math.PI * 2;
		const rise = unit(sparks) * 1.6 - 0.35;
		const speed = power * (0.3 + unit(sparks) * 0.8);
		add(sparks, {
			x, y, z, vx: Math.cos(turn) * speed, vy: Math.sin(turn) * speed + (options.ahead ?? 0), vz: rise * speed,
			life: 0.35 + unit(sparks) * 0.55, size: 0.024 + unit(sparks) * 0.042, gravity: 11, drag: 1.4, color, power: 3.8, ...options.bit,
		});
	}
}

/** Keeps a finished throw ribbon visible for a brief moment as it zips into the owl's window. */
export function addThrowArc(sparks, points, perfect) {
	sparks.arcs.push({ points: points.map((p) => [...p]), age: 0, life: perfect ? 0.26 : 0.22, perfect });
}

/** A compact stall-themed celebration kept outside the driving lanes so particles never block oncoming hazards. */
export function celebrateStall(sparks, stall, [x, y, z], side, mint, perfect) {
	const more = perfect ? 1.5 : 1;
	const emit = (count, make) => {
		for (let i = 0; i < Math.round(count * more); i++) {
			const piece = make(i);
			const from = {
				x: side * Math.max(3.15, Math.abs(x) + (unit(sparks) - 0.5) * 0.55),
				y: y + (unit(sparks) - 0.5) * 0.5,
				z: (piece.z ?? z) + (unit(sparks) - 0.5) * 0.45,
			};
			// Tag each piece with `curb: side` so stepSparks keeps it outside |x| >= 3.05 and fades it near the camera.
			add(sparks, { ...piece, ...from, curb: side, streak: 0, size: piece.size * 1.35, power: piece.power * (piece.kind === PUFF ? 0.48 : 0.55) });
		}
	};
	// Crisp window hit pop + brief spring-open of the aiming frame, both anchored to the stall kerb.
	add(sparks, { x, y, z, curb: side, streak: 0, kind: AIM_FRAME, turn: -side * 0.6, color: mint, size: 0.78, grow: 1.5, life: 0.28, power: 2.9 });
	add(sparks, { x: x - side * 0.3, y: y - 0.25, z: z - 0.42, curb: side, streak: 0, kind: SPARK, color: WHITE, size: perfect ? 0.22 : 0.17, grow: 0.75, life: 0.12, power: 2.1 }); // on the snack, below the owl's face
	for (let i = 0; i < (perfect ? 8 : 5); i++) {
		const turn = (i / (perfect ? 8 : 5)) * Math.PI * 2 + unit(sparks) * 0.3;
		const speed = perfect ? 3.8 : 2.9;
		add(sparks, {
			x: x - side * 0.3, y: y - 0.25, z: z - 0.08, curb: side,
			vx: Math.cos(turn) * speed * 0.5 + side * 0.4, vy: Math.sin(turn) * speed * 0.3, vz: Math.sin(turn) * speed * 0.8 + 0.6,
			color: i % 2 ? WHITE : mint, kind: STREAK, size: 0.04, streak: 0.055, drag: 5, life: 0.18, power: 3.3,
		});
	}
	// Start the themed pieces just in front of the stall window, still well outside the lane edge.
	x -= side * 0.48;
	y -= 0.42;
	const spread = (speed) => {
		const turn = unit(sparks) * Math.PI * 2;
		return [Math.cos(turn) * speed * 0.45 + side * speed * 0.22, Math.sin(turn) * speed * 0.45];
	};
	if (stall === 'window') {
		emit(1.3, (i) => {
			const [vx, vy] = spread(1.2);
			return { z: z + 0.32, vx, vy, vz: 1.9 + unit(sparks) * 0.8, kind: MOON, color: i % 2 ? LILAC : WHITE, size: 0.11 + unit(sparks) * 0.03, drag: 1.8, life: 0.65, power: 2.2 };
		});
		emit(6, (i) => {
			const [vx, vy] = spread(2.0);
			return { z: z + 0.2, vx, vy, vz: 1.4 + unit(sparks) * 1.8, kind: STAR, color: i % 2 ? mint : WHITE, size: 0.07 + unit(sparks) * 0.035, drag: 2.0, life: 0.58, power: 2.4 };
		});
	} else if (stall === 'noodles') {
		emit(7, (i) => ({
			z: z + 0.45,
			vx: (unit(sparks) - 0.5) * 0.65 + side * 0.15, vy: (unit(sparks) - 0.5) * 0.4, vz: 1.7 + unit(sparks) * 1.2,
			kind: PUFF, color: i % 3 ? WHITE : mint, size: 0.12 + unit(sparks) * 0.06, grow: 0.28, drag: 1.6, life: 0.68, power: 0.9,
		}));
	} else if (stall === 'nest') {
		emit(8, (i) => {
			const [vx, vy] = spread(1.8);
			return { z: z + 0.25, vx, vy, vz: 1.4 + unit(sparks) * 1.3, kind: LEAF, color: i % 3 ? mint : WHITE, size: 0.09 + unit(sparks) * 0.035, gravity: 2.2, drag: 2.6, life: 0.72, power: 2.1 };
		});
	} else if (stall === 'tea') {
		emit(9, (i) => {
			const [vx, vy] = spread(1.7);
			return { z: z + 0.4, vx, vy, vz: 2.7 + unit(sparks) * 1.6, kind: PEARL, color: i % 3 === 0 ? mint : i % 2 ? LILAC : WHITE, size: 0.07 + unit(sparks) * 0.025, gravity: 11, drag: 1.2, life: 0.64, power: 2.1 };
		});
	} else if (stall === 'arcade') {
		emit(9, (i) => {
			const [vx, vy] = spread(2.2);
			return { z: z + 0.2, vx, vy, vz: 2.1 + unit(sparks) * 1.8, kind: PIXEL, color: [mint, LILAC, WHITE][i % 3], size: 0.065 + unit(sparks) * 0.025, gravity: 8, drag: 1.4, life: 0.58, power: 2.3 };
		});
	} else if (stall === 'lantern') {
		emit(10, (i) => {
			const [vx, vy] = spread(1.6);
			return { z: z + 0.12, vx, vy, vz: 1.1 + unit(sparks) * 1.3, kind: SPARK, color: i % 4 === 0 ? LILAC : WARM_WHITE, size: 0.055 + unit(sparks) * 0.03, drag: 2.0, life: 0.75, power: 2.4 };
		});
	} else if (stall === 'pagoda') {
		emit(8, (i) => {
			const [vx, vy] = spread(1.9);
			return { z: z + 0.3, vx, vy, vz: 1.3 + unit(sparks) * 1.4, kind: STAR, color: i % 3 ? mint : WHITE, size: 0.07 + unit(sparks) * 0.035, gravity: 1.4, drag: 2.4, life: 0.72, power: 2.3 };
		});
	} else if (stall === 'letterbox') {
		emit(7, (i) => {
			const [vx, vy] = spread(1.7);
			return { z: z + 0.22, vx, vy, vz: 1.7 + unit(sparks) * 1.3, kind: ENVELOPE, color: i % 3 ? WHITE : LILAC, size: 0.095 + unit(sparks) * 0.03, gravity: 2.4, drag: 2.8, life: 0.72, power: 2.1 };
		});
	}
}

export function spill(sparks, at, count) {
	for (let i = 0; i < count; i++) {
		sparks.boxes.push({
			at: [at[0], at[1], at[2] + i * 0.27], speed: [(unit(sparks) - 0.5) * 6, 5 + unit(sparks) * 6, 4 + unit(sparks) * 3.5], size: 0.46,
			axis: [unit(sparks) - 0.5, unit(sparks) - 0.5, 0.4], spin: 6 + unit(sparks) * 9, angle: 0, age: 0, life: 1.5,
		});
	}
}

export function say(sparks, at, text, color, size = 30, life = 0.7) {
	if (text.endsWith('+0')) return;
	// Replace an older tally of the same kind, even when a smash chain changes size.
	const kind = text.startsWith('+') ? '+' : text.split(/[ !]/, 1)[0];
	const priority = kind === 'SPILLED' || kind === 'OUCH' ? 60 : kind === 'RUSH' ? 37 : size;
	const words = sparks.words.filter((word) => word.kind !== kind);
	words.unshift({ at: [...at], text, color, size, age: 0, life, kind, priority });
	words.sort((a, b) => b.priority - a.priority);
	// Spare boxes need no second line when something more important is happening.
	sparks.words = words.slice(0, words[1]?.kind === 'FULL' ? 1 : 2);
}

export function stepSparks(sparks, dt, ride) {
	for (const bit of sparks.bits) {
		bit.age += dt;
		if (bit.edge) {
			const e = bit.edge;
			const radius = 0.6 + e.reach * (1 - (1 - Math.min(1, bit.age / bit.life)) ** 3);
			bit.x = e.x + e.a * radius;
			bit.y = 0.55 + e.b * radius - bit.age * 2;
			bit.vx = e.dx * radius;
			bit.vy = e.dy * radius;
			continue;
		}
		const slow = Math.exp(-bit.drag * dt);
		bit.vx *= slow;
		bit.vy *= slow;
		bit.vz = bit.vz * slow - bit.gravity * dt;
		bit.x += bit.vx * dt;
		// The pieces of a stall fly along with him for a moment, or they would be gone before anyone saw them.
		bit.y += bit.vy * dt - ride * (bit.curb ? 0.5 : 0.55);
		bit.z += bit.vz * dt;
		bit.size += bit.grow * dt;
		if (bit.curb && bit.curb * bit.x < 3.05) {
			bit.x = bit.curb * 3.05;
			if (bit.curb * bit.vx < 0) bit.vx *= -0.3;
		}
		if (bit.z < 0.03 && bit.gravity > 0) {
			bit.z = 0.03;
			bit.vz *= -0.42;
		}
	}
	for (const arc of sparks.arcs) {
		arc.age += dt;
		for (const point of arc.points) point[1] -= ride * 0.85;
	}
	for (const box of sparks.boxes) {
		box.age += dt;
		box.angle += box.spin * dt;
		box.speed[2] -= 13 * dt;
		for (let i = 0; i < 3; i++) box.at[i] += box.speed[i] * dt;
		box.at[1] -= ride * 0.7;
		if (box.at[2] < 0.05) {
			box.at[2] = 0.05;
			box.speed[2] *= -0.45;
			box.spin *= 0.6;
		}
	}
	for (const word of sparks.words) {
		word.age += dt;
		word.at[2] += dt * 1.1 * (1 - word.age / word.life);
	}
	for (const point of sparks.trail) point.y -= ride;
	sparks.bits = sparks.bits.filter((bit) => bit.age < bit.life && bit.y > (bit.curb ? -2 : -7));
	sparks.arcs = sparks.arcs.filter((arc) => arc.age < arc.life);
	sparks.boxes = sparks.boxes.filter((box) => box.age < box.life);
	sparks.words = sparks.words.filter((word) => word.age < word.life);
	sparks.trail = sparks.trail.filter((point) => point.y > -7);
}

export function looseBoxes(sparks) {
	return sparks.boxes.map(({ at, axis, angle, size, age, life }) => {
		const long = Math.hypot(...axis);
		return { at, turn: turnAbout(axis.map((v) => v / long), angle), size: size * Math.min(1, (life - age) * 3), heat: 1.3 };
	});
}

/** wide: the screen; no word sticks out of it. */
export function drawWords(ctx, sparks, project, scale, wide, quiet = false) {
	if (!sparks.words.length) return;
	const [first] = sparks.words;
	for (const word of sparks.words) if (word.shown?.[2] !== wide || word.shown[3] !== scale) word.shown = null; // the page was turned or resized
	const isWide = scale > 0.85;
	const [anchor, top] = first.shown ?? project(first.at);
	const maxWidth = isWide ? Math.min(wide * 0.36, 460) : wide - 28 * scale;
	// While an arrow says where to dodge, only the first line stays, and small.
	const visible = quiet ? [first] : sparks.words;
	const rows = visible.map((word, i) => {
		const age = word.age / word.life;
		const pop = age < 0.14 ? 0.82 + age * 2 : 1.1 - Math.min(0.1, (age - 0.14) * 0.55);
		const width = textWidth(word.text, 1, { face: 'blade' });
		const base = i || word.shown ? Math.min(isWide ? 21 : 25, word.size * 0.65) : (isWide ? word.size * 0.92 : word.size) * pop;
		const size = Math.min((quiet ? Math.min(base, 25) : base) * scale, maxWidth / (width + 1));
		return { ...word, word, size, half: size * (width / 2 + 0.44), alpha: Math.min(1, (1 - age) * 3.2) };
	});
	// Align both rows on one centre. Reserve space for the leaning letters and the dark outline.
	const margin = Math.max(...rows.map((row) => row.half)) + (isWide ? 20 : 8) * scale;
	const m = ctx.getTransform();
	const axisAligned = Math.abs(m.b) < 1e-4 && Math.abs(m.c) < 1e-4 && m.a > 0 && m.d > 0;
	let x = Math.max(margin, Math.min(wide - margin, anchor));
	let y = first.shown ? top : top - rows[0].size * 0.5;
	if (axisAligned) {
		x = (Math.round(x * m.a + m.e) - m.e) / m.a;
		y = (Math.round(y * m.d + m.f) - m.f) / m.d;
	}
	for (const row of rows) {
		// A second line stays where it is, and as small, when the first one goes.
		if (row !== rows[0]) row.word.shown = [x, y, wide, scale];
		ctx.save();
		ctx.globalAlpha *= row.alpha * (quiet ? 0.8 : 1);
		// Subtle slanted dark backing slash keeps callouts sharp over bright signs and wet reflections.
		const padX = row.size * 0.32;
		const padY = row.size * 0.14;
		const bw = row.half * 2 + padX;
		const bh = row.size + padY * 2;
		const lean = bh * 0.18;
		const bx = x - bw / 2;
		const by = axisAligned ? (Math.round((y - padY) * m.d + m.f) - m.f) / m.d : y - padY;
		ctx.fillStyle = 'rgba(10,4,32,0.52)';
		ctx.beginPath();
		ctx.moveTo(bx + lean, by);
		ctx.lineTo(bx + bw + lean, by);
		ctx.lineTo(bx + bw - lean, by + bh);
		ctx.lineTo(bx - lean, by + bh);
		ctx.closePath();
		ctx.fill();
		drawText(ctx, row.text, x, y, row.size, { face: 'blade', lean: 0.2, color: row.color, align: 'center', edge: '#0c0424' });
		ctx.restore();
		y += row.size * 1.18 + 10 * scale;
		if (axisAligned) y = (Math.round(y * m.d + m.f) - m.f) / m.d;
	}
}
