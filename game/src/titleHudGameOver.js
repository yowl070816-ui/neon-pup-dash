// The three screens: title, HUD and game over.
import { AIM, MAX_BOXES, MAX_COMBO, TURBO_CHARGE, TURBO_SECONDS, bars, movesAhead, multiplier, nearestLane, nextOwl, nextToSmash, scoreOf } from './dodgeThrowSmash.js';
import { DISTRICTS, DISTRICT_SECONDS, RUN_SECONDS, SPRINT_SECONDS } from './risingDifficulty.js';
import { drawDigits, drawSign, drawText, textWidth } from './neonText.js';

const TAU = Math.PI * 2;
const PINK = '#ff4fd8';
const CYAN = '#37e6ff';
const SNACK = '#ffd84a';
const OWL = '#5dffb0';
const RUSH = '#6ab8ff';
const RED = '#ff5a6e';
const PLATE = 'rgba(10,4,32,0.88)';
/** Seconds until the last score has been counted out. Only then can he ride again. */
export const SCORE_SETTLED = 0.7;

export function drawLoadingScreen(ctx, view, share, time) {
	const { w, h, wide } = view;
	ctx.fillStyle = '#0a0326';
	ctx.fillRect(0, 0, w, h);
	const size = wide ? 64 : 42;
	drawSign(ctx, 'NEON PUP', w / 2, h * 0.34, size, { color: CYAN, align: 'center' });
	drawSign(ctx, 'DASH', w / 2, h * 0.34 + size * 1.6, size * 1.6, { color: PINK, align: 'center' });
	const bar = Math.min(420, w * 0.7) / 24;
	for (let i = 0; i < 24; i++) slant(ctx, w / 2 + (i - 12) * bar, h * 0.72, bar * 0.72, 14, i < share * 24 ? SNACK : 'rgba(255,255,255,0.14)');
	drawText(ctx, 'HEATING THE NOODLES', w / 2, h * 0.72 + 30, wide ? 17 : 14, { align: 'center', glow: 0.1 + 0.1 * Math.sin(time * 5) });
}

export function drawTitleScreen(ctx, view, time, best) {
	const { w, h, wide } = view;
	if (wide) {
		const u = Math.min(1, w / 1280);
		ctx.fillStyle = blend(ctx, 0, w * 0.62, 0, [[0, 'rgba(12,3,38,0.72)'], [0.62, 'rgba(12,3,38,0.45)'], [1, 'rgba(12,3,38,0)']]);
		ctx.fillRect(0, 0, w * 0.62, h);
		within(ctx, w * 0.045, h * 0.055, u * 0.94, () => titleLogo(ctx, time, 'left'));
		within(ctx, w * 0.05, h * 0.565, u, () => rules(ctx, 6, 38));
		within(ctx, w * 0.05, h * 0.72, u, () => {
			startButton(ctx, 0, 0, 520, 'PRESS ↑ TO START', time);
			keyLegend(ctx, 0, 106);
			drawText(ctx, 'AT THE EDGE, PRESS AGAIN: THROW!', 4, 172, 20, { color: OWL, edge: 'rgba(10,4,32,0.8)' });
		});
		if (best > 0) drawText(ctx, `BEST ${grouped(best)}`, w - 28, h - 76, 20, { color: SNACK, align: 'right', edge: 'rgba(10,4,32,0.8)' });
	} else upright(ctx, view, (w, h, small) => {
		within(ctx, w / 2, h * 0.05, 0.66 * Math.min(1, h / 1125), () => titleLogo(ctx, time, 'center'));
		ctx.fillStyle = blend(ctx, 0, 0, h, [[0.66, 'rgba(10,3,34,0)'], [0.78, 'rgba(10,3,34,0.6)'], [1, 'rgba(10,3,34,0.84)']]);
		ctx.fillRect(0, h * 0.66, w, h * 0.34);
		rules(ctx, w / 2 - 210, 21, h * 0.745);
		startButton(ctx, w / 2 - 210, h * 0.82, 420, 'TAP TO START', time);
		drawText(ctx, 'TAP SIDES: LANES   SWIPE: ↑ JUMP ↓ SLIDE', w / 2, h * 0.922, small, { align: 'center', edge: 'rgba(10,4,32,0.8)' });
		drawText(ctx, 'AT THE EDGE, TAP AGAIN: THROW!', w / 2, h * 0.946, small, { color: OWL, align: 'center', edge: 'rgba(10,4,32,0.8)' });
		if (best > 0) drawText(ctx, `BEST ${grouped(best)}`, w / 2, h * 0.972, 15, { color: SNACK, align: 'center' });
	});
}

/** A short upright screen gets the same page, only smaller: words must not cover the faces. small: a size that stays readable then. */
function upright(ctx, { w, h }, paint) {
	const k = Math.min(1, h / 1000);
	within(ctx, 0, 0, k, () => paint(w / k, h / k, Math.min(17, 13 / k)));
}

/** The whole game in six words. */
function rules(ctx, x, size, y = 0) {
	[['OUTRUN THE TRUCKS.', '#ffffff'], ['FEED THE OWLS.', OWL]].forEach(([text, color], i) => drawText(ctx, text, x, y + i * size * 1.3, size, { color, edge: '#0a0420' }));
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
	plate(ctx, m, top, sideW, 112 * k, feel.scorePop > 0.2 ? CYAN : undefined);
	drawText(ctx, 'SCORE', m + 20 * k, top + 16 * k, 19 * k, { color: QUIET });
	const pop = 1 + feel.scorePop * 0.1;
	drawText(ctx, grouped(scoreOf(run)), m + 24 * k, top + 51 * k, (wide ? 44 : 38) * k * pop, { face: 'blade' });

	const clockW = (wide ? 300 : 244) * k;
	const urgent = run.level.sprint;
	const color = urgent ? SNACK : '#ffffff';
	plate(ctx, w / 2 - clockW / 2, top, clockW, 150 * k, urgent ? SNACK : CYAN);
	const beat = urgent ? 1 + 0.09 * (1 - (run.time % 1)) : 1;
	drawDigits(ctx, String(Math.ceil(left)).padStart(2, '0'), w / 2, top + 18 * k - 36 * k * (beat - 1), 70 * k * beat, { color, align: 'center', glow: urgent ? 0.3 : 0.22 });
	districtBar(ctx, w / 2 - clockW / 2 + 18 * k, top + 104 * k, clockW - 36 * k, 11 * k, run.time);
	const label = urgent ? 'FINAL SPRINT x2' : `LEVEL ${run.level.index + 1}`;
	drawText(ctx, label, w / 2, top + 124 * k, Math.min(17 * k, (clockW - 56 * k) / textWidth(label, 1)), { color: urgent ? SNACK : QUIET, align: 'center' });

	const maxed = run.combo >= MAX_COMBO;
	const hot = maxed ? SNACK : OWL;
	const cx = w - m - sideW;
	plate(ctx, cx, top, sideW, 112 * k, run.combo > 0 ? hot : undefined);
	const comboLabelW = drawText(ctx, 'COMBO', cx + 20 * k, top + 16 * k, 19 * k, { color: maxed ? SNACK : QUIET });
	if (maxed) {
		const bx = cx + 28 * k + comboLabelW;
		slant(ctx, bx, top + 13 * k, 54 * k, 23 * k, SNACK);
		drawText(ctx, 'MAX', bx + 27 * k, top + 18 * k, 13 * k, { color: '#2a0a3c', align: 'center' });
	}
	const swell = 1 + feel.comboPop * 0.28;
	const times = multiplier(run);
	const tall = times > 9 ? (wide ? 48 : 42) : 62;
	drawText(ctx, `x${times}`, w - m - 24 * k, top + (56 - (tall * swell) / 2) * k, tall * k * swell, { face: 'blade', color: run.combo > 0 ? hot : '#d8d0f5', align: 'right', lean: 0.16 });
	for (let i = 0; i < MAX_COMBO; i++) {
		slant(ctx, cx + (22 + i * 14) * k, top + 62 * k, 10 * k, 30 * k, i < run.combo ? hot : 'rgba(255,255,255,0.18)');
	}

	const turboW = wide ? 250 * k : 198;
	const turboH = wide ? 55 * k : 32;
	const turboX = wide ? w - m - turboW : w / 2 - turboW / 2;
	const turboY = h - (wide ? 82 * k : 96);
	carriedBoxes(ctx, w, h, wide, k, m, turboX, run);
	turboMeter(ctx, turboX, turboY, turboW, turboH, run);
}

/** Three cells to charge; then one bar that burns down. */
function turboMeter(ctx, x, y, width, tall, run) {
	const on = run.turbo > 0;
	const readySoon = !on && run.charge === TURBO_CHARGE - 1;
	plate(ctx, x, y, width, tall, on || readySoon ? RUSH : undefined);
	const from = x + 16 + drawText(ctx, 'TURBO', x + 14, y + tall * 0.33, tall * 0.34, { color: on ? RUSH : QUIET }) + 12;
	const cell = (x + width - 12 - from) / TURBO_CHARGE;
	for (let i = 0; i < TURBO_CHARGE; i++) {
		const share = on ? Math.min(1, Math.max(0, (run.turbo / TURBO_SECONDS) * TURBO_CHARGE - i)) : 1;
		slant(ctx, from + i * cell, y + tall * 0.24, (cell - (on ? 0 : 6)) * share, tall * 0.52, on ? '#eaf6ff' : i < run.charge ? RUSH : 'rgba(255,255,255,0.18)');
	}
}

function carriedBoxes(ctx, w, h, wide, k, m, turboX, run) {
	const size = wide ? 44 * k : 30;
	const step = size * 1.22;
	const x = wide ? m + 14 * k : w / 2 - step * 2.5;
	const y = h - (wide ? 40 * k : 26);
	const trayX = x - 14 * (wide ? k : 1);
	const trayW = step * MAX_BOXES + 22 * (wide ? k : 1);
	const trayColor = run.boxes === MAX_BOXES ? SNACK : undefined;
	plate(ctx, trayX, y - size * 0.95, trayW, size * 1.25, trayColor);
	for (let i = 0; i < MAX_BOXES; i++) {
		ctx.save();
		ctx.translate(x + step * (i + 0.5) - 3 * (wide ? k : 1), y);
		ctx.globalAlpha = i < run.boxes ? 1 : 0.17;
		snackBox(ctx, size * 0.9, size * 0.6);
		ctx.restore();
	}
	let lesson = null;
	const moves = movesAhead(run);
	if (run.turbo > 0) lesson = howToSmash(run);
	else if (moves.length > 0) lesson = [moves.map((move) => MOVES[move]).join(', THEN '), '#ffffff'];
	else if (run.fed < 8 && (run.fed < 3 || run.perfects === 0)) lesson = howToThrow(run, wide);
	if (!lesson && run.fed >= 3 && run.turbo <= 0 && run.rushes < TURBO_CHARGE && run.time < 34) lesson = [`GRAB ${TURBO_CHARGE - run.charge} BLUE FOR TURBO`, RUSH];
	if (lesson) {
		const [text, color = '#ffffff'] = lesson;
		const left = wide ? trayX + trayW + 16 * k : 18;
		const right = wide ? turboX - 16 * k : w - 18;
		const avail = Math.max(120, right - left);
		const mid = (left + right) / 2;
		const padX = wide ? 18 * k : 14;
		const unitW = textWidth(text, 1) || 1;
		const fontSize = Math.min(wide ? 22 * k : 15.5, (avail - padX * 2) / unitW);
		const pillW = unitW * fontSize + padX * 2;
		const pillH = fontSize + (wide ? 18 * k : 14);
		const pillY = wide ? h - 54.5 * k - pillH / 2 : h - 122 - pillH / 2;
		ctx.save();
		ctx.fillStyle = 'rgba(10,4,32,0.84)';
		ctx.strokeStyle = color;
		ctx.lineWidth = 2;
		cutPath(ctx, mid - pillW / 2, pillY, pillW, pillH, Math.min(11, pillH * 0.28));
		ctx.fill();
		ctx.stroke();
		drawText(ctx, text, mid, pillY + (pillH - fontSize) / 2, fontSize, { color, align: 'center', edge: '#0a0420' });
		ctx.restore();
	}
}

const MOVES = { jump: 'JUMP ↑', slide: 'SLIDE ↓', round: 'DODGE' };

/** One step at a time, teaching throws early and ring timing until the first perfect (capped at 8 owls). */
function howToThrow(run, wide) {
	const timingOnly = run.fed >= 3;
	if (run.boxes === 0) return timingOnly ? null : ['GRAB THE GOLD BOXES', SNACK];
	const owl = nextOwl(run);
	if (!owl || owl.seconds > 2.4) return timingOnly ? null : ['FEED THE HUNGRY OWLS', OWL];
	const [key, name] = owl.side < 0 ? ['←', 'LEFT'] : ['→', 'RIGHT'];
	if (run.lane !== owl.side) return timingOnly ? null : [wide ? `OWL ${name}: GO ${key}` : `OWL ${name}: TAP ${name}`, OWL];
	// Seconds remaining until the aiming brackets lock onto the stall window.
	const left = owl.seconds - AIM;
	if (timingOnly && left > 1.3) return null;
	// Show NOW! 0.2s early so a typical ~0.2s human reaction lands on 0, and hide it once the 0.075s perfect window closes.
	if (left > 0.2) return [wide ? `${key} WHEN IT LOCKS` : `TAP ${name} AS IT LOCKS`, OWL];
	if (left >= -0.075) return [`NOW! ${wide ? key : `TAP ${name}`}`, '#ffffff'];
	return null;
}

/** A turbo catches and feeds by itself, but he must be steered into the hazards. */
function howToSmash(run) {
	const next = nextToSmash(run);
	if (!next || bars(next, run.lane)) return ['TURBO: SMASH THEM ALL!'];
	return [`SMASH IT: GO ${nearestLane(next, run.lane) < run.lane ? '←' : '→'}`];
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
	if (banner.small) drawText(ctx, banner.small, 0, size + 30, size * 0.34, { align: 'center' });
	ctx.restore();
}

const RANKS = [
	{ letter: 'SS', from: 260000, title: 'LEGEND!', color: '#7df9ff' },
	{ letter: 'S', from: 140000, title: 'TOP DOG!', color: SNACK },
	{ letter: 'A', from: 80000, title: 'HOT DOG!', color: PINK },
	{ letter: 'B', from: 35000, title: 'GOOD PUP!', color: CYAN },
	{ letter: 'C', from: 0, title: 'OH PUPS!', color: '#b99cff' },
];

export function rankOf(score) {
	const at = RANKS.findIndex(({ from }) => score >= from);
	const above = RANKS[at - 1];
	return { ...RANKS[at], above };
}

export function drawGameOverScreen(ctx, view, run, result, age, time) {
	const { w, h, wide } = view;
	const dark = Math.min(0.62, age * 1.4);
	ctx.fillStyle = blend(ctx, 0, wide ? w * 0.72 : 0, wide ? 0 : h * 0.7, [[0, `rgba(8,3,26,${dark})`], [0.7, `rgba(8,3,26,${dark * 0.8})`], [1, 'rgba(8,3,26,0)']]);
	ctx.fillRect(0, 0, w, h);
	const enter = 1 - (1 - Math.min(1, age * 2.4)) ** 3;
	const counted = Math.floor(result.score * Math.min(1, age / SCORE_SETTLED) ** 0.6);
	const rank = rankOf(result.score);
	const stats = [
		['OWLS FED', String(run.fed), OWL],
		['PERFECT THROWS', String(run.perfects), SNACK],
		['BEST COMBO', `x${1 + Math.min(run.bestCombo, MAX_COMBO)}`, PINK],
	];

	if (wide) {
		const u = Math.min(1, w / 1280);
		ctx.save();
		ctx.translate(w * 0.05 - (1 - enter) * 500, h * 0.075);
		ctx.scale(u, u);
		drawText(ctx, 'GAME OVER', 4, -30, 30, { gap: 3, edge: '#0a0420' });
		drawSign(ctx, rank.title, 14, 22, 82, { color: PINK, lean: 0.12, time });
		plate(ctx, 0, 122, 690, 312, CYAN);
		drawText(ctx, 'FINAL SCORE', 30, 146, 22, { color: CYAN });
		if (result.isBest && age > 1.1) ribbon(ctx, 272, 138, 'NEW BEST!', time);
		else drawText(ctx, `BEST ${grouped(result.best)}`, 660, 146, 22, { color: SNACK, align: 'right' });
		drawText(ctx, grouped(counted), 38, 198, 84, { face: 'blade' });
		ctx.fillStyle = 'rgba(55,230,255,0.26)';
		ctx.fillRect(30, 294, 460, 2);
		stats.forEach(([name, value, color], i) => {
			const y = 310 + i * 40;
			drawText(ctx, name, 32, y + 3, 24, { color: '#d9cffc' });
			drawText(ctx, value, 460, y, 29, { color, align: 'right' });
		});
		rankStamp(ctx, 580, 360, 68, rank, age);
		nextRank(ctx, 0, 456, 690, 26, result, rank, age);
		startButton(ctx, 0, 562, 690, 'PRESS ↑ TO RIDE AGAIN', time);
		ctx.restore();
	} else upright(ctx, view, (w, h) => {
		ctx.save();
		ctx.translate(w / 2, h * 0.06);
		ctx.scale(enter, enter);
		drawText(ctx, 'GAME OVER', 0, -26, 20, { align: 'center', edge: '#0a0420' });
		drawSign(ctx, rank.title, 0, 6, 48, { color: PINK, align: 'center', lean: 0.12, time });
		plate(ctx, -230, 74, 460, 254, CYAN);
		drawText(ctx, 'FINAL SCORE', -206, 96, 16, { color: CYAN });
		drawText(ctx, result.isBest ? 'NEW BEST!' : `BEST ${grouped(result.best)}`, 206, 96, 16, { color: SNACK, align: 'right' });
		drawText(ctx, grouped(counted), -200, 134, 54, { face: 'blade' });
		ctx.fillStyle = 'rgba(55,230,255,0.26)';
		ctx.fillRect(-206, 200, 302, 2);
		stats.forEach(([name, value, color], i) => {
			drawText(ctx, name, -206, 216 + i * 35, 15, { color: '#d9cffc' });
			drawText(ctx, value, 86, 212 + i * 35, 22, { color, align: 'right' });
		});
		rankStamp(ctx, 158, 262, 48, rank, age);
		nextRank(ctx, -230, 348, 460, 19, result, rank, age);
		ctx.restore();
		startButton(ctx, w / 2 - 220, h * 0.86, 440, 'TAP TO RIDE AGAIN', time);
	});
}

/** What one more run is for: the rank above this one, and how much of the way there is done. */
function nextRank(ctx, x, y, width, size, { score }, { above, from, color }, age) {
	if (age < SCORE_SETTLED) return; // or the two numbers would not add up
	const filled = 1 - (1 - Math.min(1, (age - SCORE_SETTLED) * 1.6)) ** 3;
	const goal = above ?? { from: score, title: 'YOUR OWN BEST!', color };
	const share = above ? Math.max(0, Math.min(1, (score - from) / (above.from - from))) : 1;
	const label = above ? 'NEXT:' : 'NOW BEAT';
	const goalTitle = goal.title.replace('!', '');
	const rightText = above ? `${grouped(goal.from - score)} TO GO` : '';
	const pad = size * 0.72;
	plate(ctx, x, y - size * 0.55, width, size * 3.55, goal.color);
	const leftW = textWidth(label, 1) + 0.85 + textWidth(goalTitle, 1);
	const rightW = rightText ? textWidth(rightText, 1) : 0;
	const minGap = rightText ? 1.8 : 0;
	const textSize = Math.min(size, (width - pad * 2) / (leftW + rightW + minGap));
	const textY = y + (size - textSize) * 0.5;
	const labelW = drawText(ctx, label, x + pad, textY, textSize, { color: '#ffffff' });
	drawText(ctx, goalTitle, x + pad + labelW + textSize * 0.85, textY, textSize, { color: goal.color });
	if (rightText) drawText(ctx, rightText, x + width - pad, textY, textSize, { color: '#ffffff', align: 'right' });
	const barX = x + pad;
	const barW = width - pad * 2;
	const barY = y + size * 1.55;
	const barH = size * 1.02;
	slant(ctx, barX, barY, barW, barH, 'rgba(255,255,255,0.18)');
	const done = barW * share * filled;
	if (done > size * 0.3) {
		slant(ctx, barX, barY, done, barH, goal.color);
		if (share < 0.99 && done > 10) slant(ctx, barX + done - 6, barY, 6, barH, '#ffffff');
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
	drawText(ctx, 'RANK', 0, -r * 0.7, r * 0.2, { align: 'center' });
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
	drawText(ctx, text, x + width / 2, y + 37 - size / 2, size, { align: 'center' });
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
			drawText(ctx, key, at + 24, y + 13, 22, { align: 'center' });
			at += 55;
		}
		at += 6 + drawText(ctx, what, at + 6, y + 14, 20) + 26;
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
