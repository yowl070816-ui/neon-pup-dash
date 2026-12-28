// The three screens: title, HUD and game over.
import { MAX_BOXES, MAX_COMBO, TURBO_CHARGE, TURBO_SECONDS, multiplier, scoreOf } from './run.js';
import { DISTRICTS, DISTRICT_SECONDS, RUN_SECONDS, SPRINT_SECONDS } from './difficulty.js';
import { drawDigits, drawSign, drawText, textWidth } from './neonText.js';

const TAU = Math.PI * 2;
const PINK = '#ff4fd8';
const CYAN = '#37e6ff';
const SNACK = '#ffd84a';
const DOORSTEP = '#5dffb0';
const RUSH = '#6ab8ff';
const PLATE = 'rgba(10,4,32,0.88)';

export function drawLoadingScreen(ctx, view, share, time) {
	const { w, h, wide } = view;
	ctx.fillStyle = '#0a0326';
	ctx.fillRect(0, 0, w, h);
	const size = wide ? 64 : 42;
	drawSign(ctx, 'NEON PUP', w / 2, h * 0.34, size, { color: CYAN, align: 'center' });
	drawSign(ctx, 'DASH', w / 2, h * 0.34 + size * 1.6, size * 1.6, { color: PINK, align: 'center' });
	const bar = Math.min(420, w * 0.7) / 24;
	for (let i = 0; i < 24; i++) slant(ctx, w / 2 + (i - 12) * bar, h * 0.72, bar * 0.72, 14, i < share * 24 ? SNACK : 'rgba(255,255,255,0.14)');
	drawText(ctx, 'HEATING THE NOODLES', w / 2, h * 0.72 + 30, wide ? 17 : 14, { color: '#ffffff', align: 'center', glow: 0.1 + 0.1 * Math.sin(time * 5) });
}

export function drawTitleScreen(ctx, view, time, best) {
	const { w, h, wide } = view;
	if (wide) {
		const u = Math.min(1, w / 1280);
		ctx.fillStyle = blend(ctx, 0, w * 0.62, 0, [[0, 'rgba(12,3,38,0.72)'], [0.62, 'rgba(12,3,38,0.45)'], [1, 'rgba(12,3,38,0)']]);
		ctx.fillRect(0, 0, w * 0.62, h);
		within(ctx, w * 0.05, h * 0.115, u * 0.9, () => titleLogo(ctx, time, 'left'));
		within(ctx, w * 0.05, h * 0.635, u, () => {
			startButton(ctx, 0, 0, 560, 'PRESS ↑ TO START', time);
			keyLegend(ctx, 0, 122);
		});
		if (best > 0) drawText(ctx, `BEST ${grouped(best)}`, w * 0.05 + 4, h - 44, 20, { color: SNACK });
	} else {
		within(ctx, w / 2, h * 0.07, 0.66, () => titleLogo(ctx, time, 'center'));
		startButton(ctx, w / 2 - 210, h * 0.82, 420, 'TAP TO START', time);
		drawText(ctx, 'TAP SIDES: LANES   SWIPE: ↑ JUMP ↓ SLIDE', w / 2, h * 0.93, 13, { align: 'center', edge: 'rgba(10,4,32,0.8)' });
		if (best > 0) drawText(ctx, `BEST ${grouped(best)}`, w / 2, h * 0.96, 15, { color: SNACK, align: 'center' });
	}
}

function within(ctx, x, y, size, paint) {
	ctx.save();
	ctx.translate(x, y);
	ctx.scale(size, size);
	paint();
	ctx.restore();
}

function titleLogo(ctx, time, align) {
	const flicker = time % 5.3 > 5.16 ? 0.45 : 1;
	const inset = align === 'center' ? 0 : 1;
	drawSign(ctx, 'NEON PUP', 14 * inset, 14, 84, { color: CYAN, align, lean: 0.12, time: time + 2 });
	ctx.save();
	ctx.globalAlpha = flicker;
	drawSign(ctx, 'DASH', 22 * inset, 138, 176, { color: PINK, align, lean: 0.12, time });
	ctx.restore();
	const wide = textWidth('60-SECOND SNACK DELIVERY', 25, { gap: 2.4 });
	const from = align === 'center' ? -wide / 2 : 22;
	slant(ctx, from - 22, 346, wide + 44, 46, SNACK);
	for (let i = 0; i < 3; i++) slant(ctx, from + wide + 34 + i * 20, 346, 11, 46, SNACK);
	drawText(ctx, '60-SECOND SNACK DELIVERY', from, 357, 25, { color: '#2a0a3c', gap: 2.4 });
}

const QUIET = '#b9c0f0';

export function drawGameplayHud(ctx, view, run, feel) {
	const { w, h, wide } = view;
	const left = RUN_SECONDS - run.time;
	const k = wide ? Math.min(1, w / 1180) : 0.56;
	const m = wide ? 26 : 14;
	const top = wide ? 22 : 16;

	const sideW = (wide ? 330 : 300) * k;
	plate(ctx, m, top, sideW, 112 * k);
	drawText(ctx, 'SCORE', m + 20 * k, top + 16 * k, 19 * k, { color: QUIET });
	const pop = 1 + feel.scorePop * 0.1;
	drawText(ctx, grouped(scoreOf(run)), m + 24 * k, top + 51 * k, (wide ? 44 : 38) * k * pop, { face: 'blade' });

	const clockW = (wide ? 300 : 244) * k;
	const urgent = run.level.sprint;
	const color = urgent ? SNACK : '#ffffff';
	plate(ctx, w / 2 - clockW / 2, top, clockW, 150 * k, urgent ? SNACK : undefined);
	const beat = urgent ? 1 + 0.09 * (1 - (run.time % 1)) : 1;
	drawDigits(ctx, String(Math.ceil(left)).padStart(2, '0'), w / 2, top + 18 * k - 36 * k * (beat - 1), 70 * k * beat, { color, align: 'center', glow: 0.22 });
	districtBar(ctx, w / 2 - clockW / 2 + 18 * k, top + 104 * k, clockW - 36 * k, 11 * k, run.time);
	const label = urgent ? 'FINAL SPRINT x2' : `LEVEL ${run.level.index + 1}`;
	drawText(ctx, label, w / 2, top + 124 * k, 17 * k, { color: urgent ? SNACK : QUIET, align: 'center' });

	const hot = run.combo >= MAX_COMBO ? SNACK : DOORSTEP;
	const cx = w - m - sideW;
	plate(ctx, cx, top, sideW, 112 * k);
	drawText(ctx, 'COMBO', cx + 20 * k, top + 16 * k, 19 * k, { color: QUIET });
	const swell = 1 + feel.comboPop * 0.28;
	const times = multiplier(run);
	const tall = times > 9 ? (wide ? 48 : 42) : 62;
	drawText(ctx, `x${times}`, w - m - 24 * k, top + (56 - (tall * swell) / 2) * k, tall * k * swell, { face: 'blade', color: run.combo > 0 ? hot : '#d8d0f5', align: 'right', lean: 0.16 });
	for (let i = 0; i < MAX_COMBO; i++) {
		slant(ctx, cx + (22 + i * 14) * k, top + 62 * k, 10 * k, 30 * k, i < run.combo ? hot : 'rgba(255,255,255,0.18)');
	}

	carriedBoxes(ctx, w, h, wide, run);
	turboMeter(ctx, wide ? w - 276 : w / 2 - 99, h - (wide ? 82 : 96), wide ? 250 : 198, wide ? 55 : 32, run);
}

/** Three cells to charge; then one bar that burns down. */
function turboMeter(ctx, x, y, width, tall, run) {
	const on = run.turbo > 0;
	plate(ctx, x, y, width, tall);
	const from = x + 16 + drawText(ctx, 'TURBO', x + 14, y + tall * 0.33, tall * 0.34, { color: QUIET }) + 12;
	const cell = (x + width - 12 - from) / TURBO_CHARGE;
	for (let i = 0; i < TURBO_CHARGE; i++) {
		const share = on ? Math.min(1, Math.max(0, (run.turbo / TURBO_SECONDS) * TURBO_CHARGE - i)) : 1;
		slant(ctx, from + i * cell, y + tall * 0.24, (cell - (on ? 0 : 6)) * share, tall * 0.52, on ? '#ffffff' : i < run.charge ? RUSH : 'rgba(255,255,255,0.18)');
	}
}

function carriedBoxes(ctx, w, h, wide, run) {
	const size = wide ? 44 : 30;
	const step = size * 1.22;
	const x = wide ? 40 : w / 2 - step * 2.5;
	const y = h - (wide ? 40 : 26);
	plate(ctx, x - 14, y - size * 0.95, step * MAX_BOXES + 22, size * 1.25);
	for (let i = 0; i < MAX_BOXES; i++) {
		ctx.save();
		ctx.translate(x + step * (i + 0.5) - 3, y);
		ctx.globalAlpha = i < run.boxes ? 1 : 0.17;
		snackBox(ctx, size * 0.9, size * 0.6);
		ctx.restore();
	}
	let lesson = null;
	if (run.drops === 0 && run.time < 9) lesson = run.boxes ? ['NOW RIDE THROUGH THE GREEN DOOR', DOORSTEP] : ['GRAB THE GOLD BOXES', SNACK];
	else if (run.rushes < TURBO_CHARGE && run.time < 30) lesson = [`GRAB ${TURBO_CHARGE - run.charge} BLUE FOR TURBO`, RUSH];
	if (lesson) drawText(ctx, lesson[0], w / 2 + (wide ? 20 : 0), h - (wide ? 65 : 126), wide ? 20 : 15, { color: lesson[1], align: 'center', edge: '#0a0420' });
}

function districtBar(ctx, x, y, w, h, time) {
	const cells = DISTRICTS.length;
	const gap = 5;
	const cell = (w - gap * (cells - 1)) / cells;
	for (let i = 0; i < cells; i++) {
		const share = Math.max(0, Math.min(1, (time - i * DISTRICT_SECONDS) / DISTRICT_SECONDS));
		slant(ctx, x + i * (cell + gap), y, cell, h, 'rgba(255,255,255,0.2)');
		if (share > 0) slant(ctx, x + i * (cell + gap), y, Math.max(h, cell * share), h, time >= RUN_SECONDS - SPRINT_SECONDS ? SNACK : '#ffffff');
	}
}

export function drawBanner(ctx, view, banner) {
	const { w, h, wide } = view;
	const age = banner.age / banner.life;
	const enter = 1 - (1 - Math.min(1, age * 6)) ** 3;
	ctx.save();
	ctx.globalAlpha = Math.min(1, (1 - age) * 5);
	ctx.translate(w / 2 + (1 - enter) * 160, h * (wide ? 0.235 : 0.25));
	const size = (wide ? 46 : 28) * (banner.share ?? 1);
	ctx.fillStyle = blend(ctx, -size * 9, size * 9, 0, [[0, 0], [0.3, 0.4], [0.7, 0.4], [1, 0]].map(([at, dark]) => [at, `rgba(10,3,32,${dark})`]));
	ctx.fillRect(-size * 9, -size * 0.45, size * 18, size * (banner.small ? 2.55 : 1.9));
	drawSign(ctx, banner.text, 0, 0, size, { color: banner.color, align: 'center', lean: 0.16 });
	if (banner.small) drawText(ctx, banner.small, 0, size + 30, size * 0.34, { color: '#ffffff', align: 'center' });
	ctx.restore();
}

const RANKS = [
	{ letter: 'S', from: 120000, title: 'LEGEND OF THE NIGHT SHIFT', color: SNACK },
	{ letter: 'A', from: 70000, title: 'TOP DOG COURIER', color: PINK },
	{ letter: 'B', from: 30000, title: 'GOOD PUP', color: CYAN },
	{ letter: 'C', from: 0, title: 'SNACKS WENT COLD', color: '#b99cff' },
];

export function rankOf(score) {
	const at = RANKS.findIndex(({ from }) => score >= from);
	const above = RANKS[at - 1];
	return { ...RANKS[at], next: above ? `${grouped(above.from - score)} MORE FOR RANK ${above.letter}` : null };
}

export function drawGameOverScreen(ctx, view, run, result, age, time) {
	const { w, h, wide } = view;
	const dark = Math.min(0.62, age * 1.4);
	ctx.fillStyle = blend(ctx, 0, wide ? w * 0.72 : 0, wide ? 0 : h * 0.7, [[0, `rgba(8,3,26,${dark})`], [0.7, `rgba(8,3,26,${dark * 0.8})`], [1, 'rgba(8,3,26,0)']]);
	ctx.fillRect(0, 0, w, h);
	const enter = 1 - (1 - Math.min(1, age * 2.4)) ** 3;
	const counted = Math.floor(result.score * Math.min(1, age / 1.1) ** 0.6);
	const rank = rankOf(result.score);
	const stats = [
		['SNACKS DELIVERED', String(run.delivered), DOORSTEP],
		['HAZARDS SMASHED', String(run.smashes), RUSH],
		['BEST COMBO', `x${1 + Math.min(run.bestCombo, MAX_COMBO)}`, PINK],
		['CRASHES', String(run.crashes), run.crashes ? '#ff6b81' : '#ffffff'],
	];

	if (wide) {
		const u = Math.min(1, w / 1280);
		ctx.save();
		ctx.translate(w * 0.05 - (1 - enter) * 500, h * 0.075);
		ctx.scale(u, u);
		drawSign(ctx, 'GAME OVER', 14, 14, 70, { color: PINK, lean: 0.12, time });
		plate(ctx, 0, 122, 690, 338, CYAN);
		drawText(ctx, 'FINAL SCORE', 30, 146, 22, { color: CYAN });
		if (result.isBest && age > 1.1) ribbon(ctx, 272, 138, 'NEW BEST!', time);
		else drawText(ctx, `BEST ${grouped(result.best)}`, 660, 146, 22, { color: SNACK, align: 'right' });
		drawText(ctx, grouped(counted), 38, 198, 84, { face: 'blade' });
		stats.forEach(([name, value, color], i) => {
			const y = 315 + i * 36;
			drawText(ctx, name, 32, y + 4, 21, { color: '#d9cffc' });
			drawText(ctx, value, 450, y, 26, { color, align: 'right' });
		});
		rankStamp(ctx, 572, 372, 72, rank, age);
		drawText(ctx, rank.next && age > 2.4 ? rank.next : rank.title, 4, 492, 25, { color: rank.color });
		startButton(ctx, 0, 552, 690, 'PRESS ↑ TO RIDE AGAIN', time);
		ctx.restore();
	} else {
		ctx.save();
		ctx.translate(w / 2, h * 0.06);
		ctx.scale(enter, enter);
		drawSign(ctx, 'GAME OVER', 0, 0, 44, { color: PINK, align: 'center', lean: 0.12, time });
		plate(ctx, -230, 74, 460, 290, CYAN);
		drawText(ctx, 'FINAL SCORE', -206, 96, 16, { color: CYAN });
		drawText(ctx, result.isBest ? 'NEW BEST!' : `BEST ${grouped(result.best)}`, 206, 96, 16, { color: SNACK, align: 'right' });
		drawText(ctx, grouped(counted), -200, 134, 54, { face: 'blade' });
		stats.forEach(([name, value, color], i) => {
			drawText(ctx, name, -206, 216 + i * 35, 15, { color: '#d9cffc' });
			drawText(ctx, value, 86, 212 + i * 35, 22, { color, align: 'right' });
		});
		rankStamp(ctx, 158, 276, 48, rank, age);
		if (age > 1.1) drawText(ctx, rank.next ?? rank.title, 0, 386, 17, { color: rank.color, align: 'center', glow: 0.2 });
		ctx.restore();
		startButton(ctx, w / 2 - 220, h * 0.86, 440, 'TAP TO RIDE AGAIN', time);
	}
}

export function drawSoundHint(ctx, view, muted, toast) {
	const { w, h, wide } = view;
	if (toast) drawText(ctx, toast.text, w / 2, h * 0.88, wide ? 24 : 17, { color: CYAN, align: 'center', glow: 0.2 });
	else if (wide) {
		const text = muted ? 'M: UNMUTE' : 'M: MUTE';
		drawText(ctx, text, w - 28, h - 40, 14, { align: 'right', edge: 'rgba(10,4,32,0.8)' });
	}
}

function rankStamp(ctx, x, y, r, rank, age) {
	const land = Math.min(1, Math.max(0, (age - 1.1) * 5));
	if (land <= 0) return;
	ctx.save();
	ctx.translate(x, y);
	ctx.rotate(-0.16);
	const size = 1 + (1 - land) * 1.4;
	ctx.scale(size, size);
	ctx.globalAlpha = land;
	ctx.fillStyle = '#1b0a3d';
	ctx.strokeStyle = rank.color;
	ctx.lineWidth = r * 0.12;
	ctx.beginPath();
	for (let i = 0; i < 32; i++) {
		const turn = (i / 32) * TAU;
		const edge = i % 2 ? r * 1.03 : r * 0.92;
		ctx.lineTo(Math.cos(turn) * edge, Math.sin(turn) * edge);
	}
	ctx.closePath();
	ctx.fill();
	ctx.stroke();
	drawText(ctx, 'RANK', 0, -r * 0.7, r * 0.2, { color: '#ffffff', align: 'center' });
	drawText(ctx, rank.letter, 0, -r * 0.36, r * 0.9, { face: 'blade', color: rank.color, align: 'center' });
	ctx.restore();
}

function ribbon(ctx, x, y, text, time) {
	const width = textWidth(text, 22) + 40;
	ctx.save();
	ctx.translate(x + width / 2, y + 19);
	ctx.rotate(Math.sin(time * 6) * 0.02);
	slant(ctx, -width / 2, -19, width, 38, SNACK);
	drawText(ctx, text, 0, -11, 22, { color: '#3b1400', align: 'center' });
	ctx.restore();
}

function startButton(ctx, x, y, width, text, time) {
	const pulse = 0.5 + 0.5 * Math.sin(time * 5);
	ctx.save();
	ctx.fillStyle = `rgba(255,79,216,${0.16 + pulse * 0.14})`;
	cutPath(ctx, x - 9, y - 9, width + 18, 92, 25);
	ctx.fill();
	ctx.fillStyle = '#ff2fb4';
	ctx.strokeStyle = '#ffffff';
	ctx.lineWidth = 4;
	cutPath(ctx, x, y, width, 74, 20);
	ctx.fill();
	ctx.stroke();
	const size = Math.min(29, (width - 84) / (textWidth(text, 1) || 1));
	for (const at of [x + 16, x + width - 26]) slant(ctx, at, y + 24, 10, 26, '#ffffff');
	drawText(ctx, text, x + width / 2, y + 37 - size / 2, size, { color: '#ffffff', align: 'center' });
	ctx.restore();
}

function keyLegend(ctx, x, y) {
	let at = x;
	for (const [keys, what] of [['←→', 'LANES'], ['↑', 'JUMP'], ['↓', 'SLIDE']]) {
		for (const key of keys) {
			ctx.fillStyle = 'rgba(10,4,32,0.85)';
			ctx.strokeStyle = CYAN;
			ctx.lineWidth = 3;
			cutPath(ctx, at, y, 48, 48, 11);
			ctx.fill();
			ctx.stroke();
			drawText(ctx, key, at + 24, y + 13, 22, { color: '#ffffff', align: 'center' });
			at += 55;
		}
		at += 6 + drawText(ctx, what, at + 6, y + 14, 20, { color: '#ffffff' }) + 26;
	}
}

function plate(ctx, x, y, w, h, color = '#6d74c4') {
	ctx.save();
	ctx.fillStyle = PLATE;
	ctx.strokeStyle = color;
	ctx.lineWidth = 2.5;
	const cut = Math.min(20, h * 0.22);
	cutPath(ctx, x, y, w, h, cut);
	ctx.fill();
	ctx.stroke();
	ctx.lineWidth = 7;
	ctx.beginPath();
	ctx.moveTo(x, y + cut * 2.2);
	ctx.lineTo(x, y + cut);
	ctx.lineTo(x + cut, y);
	ctx.lineTo(x + cut * 3, y);
	ctx.stroke();
	for (let i = 0; i < 3; i++) slant(ctx, x + w - cut * 1.6 - i * 9, y + h - 3, 5, 6, color);
	ctx.restore();
}

function blend(ctx, x0, x1, y1, stops) {
	const paint = ctx.createLinearGradient(x0, 0, x1, y1);
	for (const stop of stops) paint.addColorStop(...stop);
	return paint;
}

function cutPath(ctx, x, y, w, h, cut) {
	ctx.beginPath();
	for (const [px, py] of [[x + cut, y], [x + w, y], [x + w, y + h - cut], [x + w - cut, y + h], [x, y + h], [x, y + cut]]) ctx.lineTo(px, py);
	ctx.closePath();
}

function slant(ctx, x, y, w, h, color) {
	const lean = h * 0.13;
	ctx.fillStyle = color;
	ctx.beginPath();
	for (const [px, py] of [[x + lean, y], [x + w + lean, y], [x + w - lean, y + h], [x - lean, y + h]]) ctx.lineTo(px, py);
	ctx.fill();
}

function snackBox(ctx, w, h) {
	ctx.fillStyle = blend(ctx, -w / 2, w / 2, 0, [[0, '#ffe08a'], [1, '#ffac1f']]);
	ctx.strokeStyle = '#2a0f3a';
	ctx.lineWidth = h * 0.09;
	ctx.lineJoin = 'round';
	ctx.beginPath();
	ctx.moveTo(-w * 0.3, -h);
	ctx.quadraticCurveTo(0, -h * 1.7, w * 0.3, -h);
	ctx.stroke();
	ctx.beginPath();
	ctx.moveTo(-w * 0.5, -h);
	ctx.lineTo(w * 0.5, -h);
	ctx.lineTo(w * 0.4, 0);
	ctx.lineTo(-w * 0.4, 0);
	ctx.closePath();
	ctx.fill();
	ctx.stroke();
	ctx.fillStyle = '#d81e4a';
	ctx.beginPath();
	ctx.ellipse(0, -h * 0.32, h * 0.2, h * 0.16, 0, 0, TAU);
	for (const [x, y] of [[-0.26, -0.55], [-0.09, -0.69], [0.09, -0.69], [0.26, -0.55]]) {
		ctx.moveTo((x + 0.07) * h, y * h);
		ctx.arc(x * h, y * h, h * 0.075, 0, TAU);
	}
	ctx.fill();
}

function grouped(value) {
	return String(value).replace(/\B(?=(\d{3})+$)/g, ',');
}
