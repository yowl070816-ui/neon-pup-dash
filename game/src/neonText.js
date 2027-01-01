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
	let ox = x - width * unit * { left: 0, center: 0.5, right: 1 }[align];
	let oy = y;
	const m = ctx.getTransform();
	// Snap non-rotated text origins onto whole device pixels so small and 4K glyphs stay crisp.
	if (Math.abs(m.b) < 1e-4 && Math.abs(m.c) < 1e-4 && m.a > 0 && m.d > 0) {
		ox = (Math.round(ox * m.a + m.e) - m.e) / m.a;
		oy = (Math.round(oy * m.d + m.f) - m.f) / m.d;
	}
	ctx.save();
	ctx.translate(ox, oy);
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
	const m = ctx.getTransform();
	const pxSize = size * Math.hypot(m.a, m.b);
	const edgeWidth = Math.max(1.06, Math.min(1.42, 1.44 - pxSize * 0.005));
	return onGrid(ctx, text, x, y, size, options, (path) => {
		ctx.strokeStyle = edge ?? color;
		ctx.lineJoin = 'round';
		ctx.lineCap = 'round';
		ctx.lineWidth = edge ? edgeWidth : 1.55;
		if (edge) ctx.stroke(path);
		const alpha = ctx.globalAlpha;
		if (glow > 0) {
			ctx.strokeStyle = color;
			ctx.lineWidth = 1.65;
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

// The outline also drives the bent tubes on the shop signs.
const badge = 'M0.3 2.5L0.4 0.2L2 1.25L4 1.25L5.6 0.2L5.7 2.5L5 4.65L3 5.85L1 4.65L0.3 2.5M1.45 2.7L2.25 2.95M4.55 2.7L3.75 2.95M2.53 4L3.47 4L3 4.45L2.53 4';
let emblem;

export function drawMark(ctx, x, y, size, color = '#37e6ff') {
	emblem ??= new Path2D(badge);
	ctx.save();
	ctx.translate(x, y);
	ctx.scale(size / 6, size / 6);
	ctx.translate(-3, -3);
	ctx.lineJoin = 'round';
	ctx.lineCap = 'round';
	ctx.lineWidth = 0.58;
	ctx.strokeStyle = color;
	ctx.stroke(emblem);
	ctx.restore();
}

// The top rail has a delivery arrow between words. The lower rail wraps around the courier.
const nameplate = [
	'M0 90V0H23L55 46V0H79V90H56L24 45V90Z',
	'M86 90V17L103 0H161L151 21H111V35H150L141 54H111V69H161L151 90Z',
	'M163 73V18L181 0H229L245 16V72L227 90H180ZM189 26V64L194 69H214L219 64V21H194Z',
	'M252 90V0H275L307 46V0H331V90H308L276 45V90Z',
	'M376 90V0H440L457 17V49L440 66H402V80L392 90ZM402 21V45H425L431 39V21Z',
	'M464 0H490V63L496 69H520V0H546V73L529 90H481L464 73Z',
	'M553 90V0H617L634 17V49L617 66H579V80L569 90ZM579 21V45H602L608 39V21Z',
].join('');
const dash = [
	'M-10 269V154L14 137H-24L-7 107H122L156 141V236L123 269ZM35 147V229H100L111 218V157L101 147Z',
	'M163 269V148L204 107H310V269H264V221H209V253L193 269ZM209 164V185H264V146H227Z',
	'M319 269L335 230H426V208H349L319 178V137L349 107H476L458 146H365V168H441L472 199V239L442 269Z',
	'M481 269V107H527V168H590V107H617Q598 118 616 130C591 136 592 155 615 156Q604 175 636 182V253L620 269H590V208H527V269Z',
].join('');

function printLogo(density) {
	const sheet = document.createElement('canvas');
	sheet.width = Math.max(140, Math.round(730 * density));
	sheet.height = Math.max(65, Math.round(430 * density));
	const pen = sheet.getContext('2d');
	pen.scale(sheet.width / 730, sheet.height / 430);
	pen.transform(1, 0, -0.15, 1, 84, 15);
	pen.lineJoin = 'round';
	const ink = (d, color) => {
		pen.fillStyle = color;
		pen.fill(new Path2D(d), 'evenodd');
	};
	const stretched = (d, tall, down) => {
		const path = new Path2D();
		path.addPath(new Path2D(d), new DOMMatrix([1, 0, 0, tall, 0, down]));
		return path;
	};
	const top = stretched(nameplate, 1.26, 0);
	const base = stretched(dash, 1.48, 136 - 107 * 1.48);
	const rail = (path, y, h, tint, side) => {
		const enamel = pen.createLinearGradient(0, y, 0, y + h);
		for (const [at, color] of [[0, '#fff'], [0.39, '#fff'], [0.4, side], [1, tint]]) enamel.addColorStop(at, color);
		for (const [x, dy, width, color] of [[3, 8, 14, tint], [1, 5, 16, '#190835'], [-3, 0, 4, '#ff4fd8'], [4, 1, 4, '#37e6ff']]) {
			pen.save();
			pen.translate(x, dy);
			pen.strokeStyle = color;
			pen.lineWidth = width;
			pen.stroke(path);
			pen.restore();
		}
		pen.fillStyle = enamel;
		pen.fill(path, 'evenodd');
	};
	rail(top, 0, 113, '#37e6ff', '#affbff');
	rail(base, 136, 240, '#ff4fd8', '#ffb4ed');
	ink('M338 30L369 57L338 84L348 57Z', '#ff4fd8');
	pen.fillStyle = '#190835';
	pen.fill(stretched('M35 147V229H100L111 218V157L101 147Z', 1.48, 136 - 107 * 1.48));
	drawMark(pen, 73, 256, 62, '#53cee9');

	// A bitten enamel edge exposes the violet core and three polished facets.
	pen.save();
	pen.transform(1, 0, 0, 1.48, 0, 136 - 107 * 1.48);
	ink('M617 107Q598 118 616 130C591 136 592 155 615 156Q604 175 636 182V191Q598 186 604 162C582 156 584 136 605 128Q594 117 609 107Z', '#7b195a');
	ink('M599 120L616 130L605 134Z M594 149Q600 156 615 156L607 163Z M610 169Q619 180 636 182V187Q618 184 610 169Z', '#68f5ff');
	ink('M605 128Q586 141 596 153Q581 139 605 128Z M604 162Q602 182 636 191V195Q597 190 604 162Z', '#fff0fc');
	pen.restore();
	for (const [x, y, r, angle] of [[646, 161, 13, 0.5], [631, 194, 8, -0.2], [663, 214, 6, 0.6]]) {
		pen.save();
		pen.translate(x, y);
		pen.rotate(angle);
		pen.scale(r, r);
		ink('M-1.4 -1.2L1.3 -0.9L1 1L-0.4 1.6L-1.5 0.5Z', '#190835');
		ink('M-1 -0.8L1 -0.6L0.6 0.8L-0.3 1.2Z', '#ff4fd8');
		ink('M-1 -0.8L1 -0.6L-0.1 0.5L-1 0Z', '#fff');
		pen.restore();
	}
	return sheet;
}

const logos = new Map();

/** Rasterizes the title logo at the canvas's active device-pixel density for native 1:1 sharpness up to 4K. */
function logoFor(density) {
	const key = Math.max(0.4, Math.min(4.5, Math.round(density * 50) / 50));
	let sheet = logos.get(key);
	if (sheet) return sheet;
	if (logos.size >= 4) logos.clear();
	sheet = printLogo(key);
	logos.set(key, sheet);
	return sheet;
}

export function drawLogo(ctx, time = 0, align = 'left') {
	const m = ctx.getTransform();
	const density = Math.hypot(m.a, m.b) || 1;
	const sheet = logoFor(density);
	let x = align === 'center' ? -365 : 0;
	let y = 0;
	if (Math.abs(m.b) < 1e-4 && Math.abs(m.c) < 1e-4 && m.a > 0 && m.d > 0) {
		x = (Math.round(x * m.a + m.e) - m.e) / m.a;
		y = (Math.round(y * m.d + m.f) - m.f) / m.d;
	}
	ctx.save();
	ctx.imageSmoothingEnabled = true;
	ctx.imageSmoothingQuality = 'high';
	ctx.drawImage(sheet, x, y, 730, 430);
	const phase = time % 4.6;
	if (phase > 4.5) {
		const sx = sheet.width / 730;
		const sy = sheet.height / 430;
		const slip = 6 * Math.sin((phase - 4.5) * Math.PI * 10);
		ctx.drawImage(sheet, 10 * sx, 62 * sy, 680 * sx, 6 * sy, x + 10 + slip, y + 62, 680, 6);
		ctx.drawImage(sheet, 10 * sx, 226 * sy, 680 * sx, 9 * sy, x + 10 - slip, y + 226, 680, 9);
	}
	ctx.restore();
}
