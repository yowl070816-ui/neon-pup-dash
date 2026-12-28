// Small things that fly for a moment: sparks, puffs, rings, rain, loose boxes and words.
import { turnAbout, turnTimes } from './matrix.js';
import { drawText } from './neonText.js';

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

export function burst(sparks, at, count, color, power = 5, options = {}) {
	for (let i = 0; i < count; i++) {
		const turn = Math.random() * Math.PI * 2;
		const rise = Math.random() * 1.6 - 0.35;
		const speed = power * (0.3 + Math.random() * 0.8);
		add(sparks, {
			x: at[0], y: at[1], z: at[2], vx: Math.cos(turn) * speed, vy: Math.sin(turn) * speed + (options.ahead ?? 0), vz: rise * speed,
			life: 0.35 + Math.random() * 0.55, size: 0.025 + Math.random() * 0.045, gravity: 11, drag: 1.4, color, power: 5, ...options.bit,
		});
	}
}

export function ring(sparks, at, color, size = 0.5, grow = 9) {
	add(sparks, { x: at[0], y: at[1], z: at[2], color, kind: RING, size, grow, life: 0.42, streak: 0, power: 2.2 });
}

export function spill(sparks, at, count) {
	for (let i = 0; i < count; i++) {
		sparks.boxes.push({
			at: [at[0], at[1], at[2] + i * 0.27], speed: [(Math.random() - 0.5) * 6, 5 + Math.random() * 6, 4 + Math.random() * 3.5], size: 0.46,
			axis: [Math.random() - 0.5, Math.random() - 0.5, 0.4], spin: 6 + Math.random() * 9, angle: 0, age: 0, life: 1.5,
		});
	}
}

export function toss(sparks, from, count) {
	for (let i = 0; i < count; i++) {
		sparks.boxes.push({
			at: [from[0], from[1], from[2] + i * 0.27], speed: [(Math.random() - 0.5) * 1.5 - from[0] * 0.4, 15 + i * 1.6, 4.2 + i * 0.5], size: 0.46,
			axis: [1, 0.2, 0.3], spin: 7, angle: 0, age: 0, life: 0.62, shrink: true,
		});
	}
}

export function say(sparks, at, text, color, size = 30, life = 0.7) {
	// Never more than two at once.
	sparks.words = sparks.words.filter((word) => word.size !== size).slice(-1);
	sparks.words.push({ at: [...at], text, color, size, age: 0, life });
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
		box.at[1] -= ride * (box.shrink ? 0.25 : 0.7);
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
	return sparks.boxes.map(({ at, axis, angle, size, age, life, shrink }) => {
		const long = Math.hypot(...axis);
		const left = shrink ? Math.min(1, (life - age) * 5) : Math.min(1, (life - age) * 3);
		return { at, turn: turnTimes(turnAbout(axis.map((v) => v / long), angle), [0, 0, 0, 1]), size: size * left, heat: 1.3 };
	});
}

export function drawWords(ctx, sparks, project, scale) {
	let last = null;
	for (const word of sparks.words) {
		let [x, y] = project(word.at);
		if (last !== null && Math.abs(y - last) < 62 * scale) y = last - 62 * scale;
		last = y;
		const age = word.age / word.life;
		const pop = age < 0.14 ? 0.6 + (age / 0.14) * 0.55 : 1.15 - Math.min(0.15, (age - 0.14) * 0.6);
		ctx.save();
		ctx.globalAlpha = Math.min(1, (1 - age) * 3);
		const size = word.size * pop * scale;
		drawText(ctx, word.text, x, y - size / 2, size, { face: 'blade', lean: 0.2, color: word.color, align: 'center', edge: '#12062c' });
		ctx.restore();
	}
}
