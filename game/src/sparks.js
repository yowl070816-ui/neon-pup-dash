// Small things that fly for a moment: sparks, puffs, rings, rain, loose boxes and words.
import { turnAbout } from './gl.js';
import { drawText, textWidth } from './neonText.js';

const MOST = 420;
export const SPARK = 0;
export const PUFF = 1;
export const RING = 2;
export const STREAK = 3;

export function createSparks() {
	return { bits: [], words: [], boxes: [], trail: [] };
}

export function add(sparks, bit) {
	if (sparks.bits.length < MOST) sparks.bits.push({ age: 0, life: 0.6, size: 0.05, grow: 0, gravity: 0, drag: 0, streak: 0.03, kind: SPARK, power: 3, vx: 0, vy: 0, vz: 0, ...bit });
}

export function burst(sparks, [x, y, z], count, color, power = 5, options = {}) {
	for (let i = 0; i < count; i++) {
		const turn = Math.random() * Math.PI * 2;
		const rise = Math.random() * 1.6 - 0.35;
		const speed = power * (0.3 + Math.random() * 0.8);
		add(sparks, {
			x, y, z, vx: Math.cos(turn) * speed, vy: Math.sin(turn) * speed + (options.ahead ?? 0), vz: rise * speed,
			life: 0.35 + Math.random() * 0.55, size: 0.025 + Math.random() * 0.045, gravity: 11, drag: 1.4, color, power: 5, ...options.bit,
		});
	}
}

export function ring(sparks, [x, y, z], color, size = 0.5, grow = 9) {
	add(sparks, { x, y, z, color, kind: RING, size, grow, life: 0.42, streak: 0, power: 2.2 });
}

export function spill(sparks, at, count) {
	for (let i = 0; i < count; i++) {
		sparks.boxes.push({
			at: [at[0], at[1], at[2] + i * 0.27], speed: [(Math.random() - 0.5) * 6, 5 + Math.random() * 6, 4 + Math.random() * 3.5], size: 0.46,
			axis: [Math.random() - 0.5, Math.random() - 0.5, 0.4], spin: 6 + Math.random() * 9, angle: 0, age: 0, life: 1.5,
		});
	}
}

export function say(sparks, at, text, color, size = 30, life = 0.7) {
	// Replace an older tally of the same kind, even when a smash chain changes size.
	const kind = text.startsWith('+') ? '+' : text.split(/[ !]/, 1)[0];
	const priority = kind === 'RUSH' ? 41 : size;
	const words = sparks.words.filter((word) => word.kind !== kind);
	words.unshift({ at: [...at], text, color, size, age: 0, life, kind, priority });
	words.sort((a, b) => b.priority - a.priority);
	// Spare boxes need no second line when something more important is happening.
	sparks.words = words.slice(0, words[1]?.kind === 'FULL' ? 1 : 2);
}

export function stepSparks(sparks, dt, ride) {
	for (const bit of sparks.bits) {
		bit.age += dt;
		const slow = Math.exp(-bit.drag * dt);
		bit.vx *= slow;
		bit.vy *= slow;
		bit.vz = bit.vz * slow - bit.gravity * dt;
		bit.x += bit.vx * dt;
		bit.y += bit.vy * dt - ride * (bit.kind === RING ? 0.2 : 0.55);
		bit.z += bit.vz * dt;
		bit.size += bit.grow * dt;
		if (bit.z < 0.03 && bit.gravity > 0) {
			bit.z = 0.03;
			bit.vz *= -0.42;
		}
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
	sparks.bits = sparks.bits.filter((bit) => bit.age < bit.life && bit.y > -7);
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
export function drawWords(ctx, sparks, project, scale, wide) {
	if (!sparks.words.length) return;
	const [first] = sparks.words;
	for (const word of sparks.words) if (word.shown?.[2] !== wide || word.shown[3] !== scale) word.shown = null; // the page was turned or resized
	const [anchor, top] = first.shown ?? project(first.at);
	const rows = sparks.words.map((word, i) => {
		const age = word.age / word.life;
		const pop = age < 0.14 ? 0.8 + age * 2.5 : 1.15 - Math.min(0.15, (age - 0.14) * 0.6);
		const width = textWidth(word.text, 1, { face: 'blade' });
		const size = Math.min(i || word.shown ? Math.min(30, word.size) : word.size * pop, (wide / scale - 24) / (width + 1)) * scale;
		return { ...word, word, size, half: size * (width / 2 + 0.44), alpha: Math.min(1, (1 - age) * 3) };
	});
	// Align both rows on one centre. Reserve space for the leaning letters and the dark outline.
	const margin = Math.max(...rows.map((row) => row.half)) + 8 * scale;
	const x = Math.max(margin, Math.min(wide - margin, anchor));
	let y = first.shown ? top : top - rows[0].size / 2;
	for (const row of rows) {
		// A second line stays where it is, and as small, when the first one goes.
		if (row !== rows[0]) row.word.shown = [x, y, wide, scale];
		ctx.save();
		ctx.globalAlpha *= row.alpha;
		drawText(ctx, row.text, x, y, row.size, { face: 'blade', lean: 0.2, color: row.color, align: 'center', edge: '#12062c' });
		ctx.restore();
		y += row.size * 1.25 + 14 * scale;
	}
}
