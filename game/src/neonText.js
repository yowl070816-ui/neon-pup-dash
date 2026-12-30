// The game's own lettering, cut in art/letters.py: `blade` for names and big words, `tech` for small print and
// `digital` for the clock. Letters stand on a grid 6 high, y down.
import { loadArrays } from './gl.js';

const SPACE = 2.6;
const lines = new Map();
let faces = {};

export async function loadLetters() {
	faces = (await loadArrays('art/letters.bin')).info.faces;
	for (const face of Object.values(faces)) for (const letter of Object.values(face.letters)) letter[1] = new Path2D(letter[1]);
}

function lineOf(text, face, gap) {
	const key = `${face}${gap}${text}`;
	let line = lines.get(key);
	if (line) return line;
	const { letters = {}, gap: usual = 2 } = faces[face] ?? {};
	line = { path: new Path2D(), width: 0 };
	for (const char of text) {
		const [width, path] = letters[char] ?? [SPACE];
		if (path) line.path.addPath(path, new DOMMatrix([1, 0, 0, 1, line.width, 0]));
		line.width += width + (gap ?? usual);
	}
	line.width = Math.max(0, line.width - (gap ?? usual));
	if (lines.size > 300) lines.clear();
	if (letters.A || letters[0]) lines.set(key, line);
	return line;
}

export const textWidth = (text, size, { face = 'tech', gap } = {}) => (lineOf(text, face, gap).width * size) / 6;

/** Does `paint` on a line's own grid. Returns the width in pixels. */
function onGrid(ctx, text, x, y, size, { face = 'tech', gap, align = 'left', lean = 0 }, paint) {
	const { path, width } = lineOf(text, face, gap);
	const unit = size / 6;
	ctx.save();
	ctx.translate(x - width * unit * { left: 0, center: 0.5, right: 1 }[align], y);
	ctx.transform(unit, 0, -lean * unit, unit, lean * unit * 3, 0);
	ctx.lineJoin = 'miter';
	ctx.miterLimit = 3;
	paint(path, width);
	ctx.restore();
	return width * unit;
}

/** Flat letters, `size` pixels tall, their top at y. edge: a dark rim. */
export function drawText(ctx, text, x, y, size, options = {}) {
	const { color = '#ffffff', glow = 0, edge } = options;
	return onGrid(ctx, text, x, y, size, options, (path) => {
		ctx.strokeStyle = edge ?? color;
		ctx.lineWidth = edge ? 1.3 : 1.7;
		if (edge) ctx.stroke(path);
		const alpha = ctx.globalAlpha;
		if (glow > 0) {
			ctx.globalAlpha = alpha * glow;
			ctx.stroke(path);
			ctx.globalAlpha = alpha;
		}
		ctx.fillStyle = color;
		ctx.fill(path);
	});
}

export function drawDigits(ctx, text, x, y, size, options) {
	const all = { ...options, face: 'digital' };
	const alpha = ctx.globalAlpha;
	ctx.globalAlpha = alpha * 0.065;
	drawText(ctx, text.replace(/\d/g, '8'), x, y, size, { ...all, glow: 0 });
	ctx.globalAlpha = alpha;
	return drawText(ctx, text, x, y, size, all);
}

/** A sign of thick sheet, torn along the middle by a bad signal. */
export function drawSign(ctx, text, x, y, size, options = {}) {
	const { color = '#ff4fd8', body = '#22085c', time = 0 } = options;
	const jolt = time % 4.1 > 3.95 ? Math.sin(time * 90) * 1.1 : 0;
	return onGrid(ctx, text, x, y, size, { face: 'blade', ...options }, (path, width) => {
		const alpha = ctx.globalAlpha;
		ctx.strokeStyle = color;
		for (const [thick, share] of [[2.8, 0.06], [1.7, 0.2]]) {
			ctx.lineWidth = thick;
			ctx.globalAlpha = alpha * share;
			ctx.stroke(path);
		}
		ctx.globalAlpha = alpha;
		const shine = ctx.createLinearGradient(0, -0.4, 0, 6.4);
		for (const [at, tone] of [[0, '#ffffff'], [0.34, '#ffffff'], [0.60, color], [1, color]]) shine.addColorStop(at, tone);
		for (const [top, bottom, slip] of [[-3, 3.8, jolt], [3.8, 9, 0.24 - jolt * 0.6]]) {
			ctx.save();
			ctx.beginPath();
			ctx.moveTo(-9, top + 0.9);
			ctx.lineTo(width + 9, top - width * 0.1);
			ctx.lineTo(width + 9, bottom - width * 0.1);
			ctx.lineTo(-9, bottom + 0.9);
			if (text.length < 9) ctx.clip();
			const layer = (dx, dy, fill) => {
				ctx.save();
				ctx.translate(slip + dx, dy);
				ctx.fillStyle = fill;
				ctx.fill(path);
				ctx.restore();
			};
			for (let i = 5; i > 0; i--) layer(i * 0.1, i * 0.12, i > 4 ? color : body);
			layer(-0.24, 0.02, '#ff2f6d');
			layer(0.2, -0.04, '#22e4ff');
			layer(0, 0, shine);
			ctx.restore();
			if (text.length >= 9) break;
		}
	});
}
