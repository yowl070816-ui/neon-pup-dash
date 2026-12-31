// The three screens: title, HUD and game over, styled as a late-night snack courier terminal.
import { AIM, CREW, LIFT_SECONDS, canLift, LANE_WIDTH, MAX_BOXES, MAX_COMBO, TURBO_CHARGE, TURBO_SECONDS, bars, dangerAhead, movesAhead, multiplier, nearestLane, nextOwl, nextToSmash, scoreOf } from './dodgeThrowSmash.js';
import { DISTRICTS, DISTRICT_SECONDS, RUN_SECONDS, SPRINT_SECONDS } from './risingDifficulty.js';
import { drawDigits, drawLogo, drawMark, drawSign, drawText, textWidth } from './neonText.js';

const TAU = Math.PI * 2;
const PINK = '#ff4fd8';
const CYAN = '#37e6ff';
const SNACK = '#ffd84a';
const OWL = '#5dffb0';
const RUSH = '#6ab8ff';
const RED = '#ff5a6e';
const INK = '#0a0420';
const PLATE = 'rgba(11,5,34,0.88)';
const QUIET = '#b9c0f0';
const MUTED = 'rgba(185,192,240,0.42)';
/** Seconds until the last score has been counted out. Only then can he ride again. */
export const SCORE_SETTLED = 0.7;

export function drawLoadingScreen(ctx, view, share, time) {
	const { w, h, wide } = view;
	ctx.fillStyle = '#0a0326';
	ctx.fillRect(0, 0, w, h);
	const size = Math.min(wide ? 0.72 : 0.48, w / 760);
	within(ctx, w / 2, h * 0.62 - 325 * size, size, () => drawLogo(ctx, time, 'center'));
	const bar = Math.min(420, w * 0.7) / 24;
	for (let i = 0; i < 24; i++) slant(ctx, w / 2 + (i - 12) * bar, h * 0.72, bar * 0.72, 14, i < share * 24 ? SNACK : 'rgba(255,255,255,0.14)');
	drawText(ctx, 'HEATING THE NOODLES', w / 2, h * 0.72 + 30, wide ? 17 : 14, { align: 'center', glow: 0.1 + 0.1 * Math.sin(time * 5) });
}

export function drawTitleScreen(ctx, view, time, best) {
	const { w, h, wide } = view;
	if (wide) {
		const u = Math.min(1, w / 1280);
		ctx.fillStyle = blend(ctx, 0, w * 0.66, 0, [[0, 'rgba(8,3,28,0.88)'], [0.64, 'rgba(8,3,28,0.58)'], [1, 'rgba(8,3,28,0)']]);
		ctx.fillRect(0, 0, w * 0.66, h);
		// Subtle corporate terminal corner registration ticks framing the standby screen.
		terminalCorner(ctx, 18, 18, 22, 1, 1, CYAN);
		terminalCorner(ctx, w - 18, 18, 22, -1, 1, PINK);
		terminalCorner(ctx, 18, h - 18, 22, 1, -1, PINK);
		within(ctx, w * 0.045, h * 0.050, u * 0.92, () => titleLogo(ctx, time, 'left'));
		within(ctx, w * 0.048, h * 0.532, u, () => rules(ctx, 4, 38, 0, 'left'));
		within(ctx, w * 0.048, h * 0.738, u, () => {
			startButton(ctx, 0, 0, 560, 'PRESS ↑ TO START', time);
			keyLegend(ctx, 0, 94);
		});
		if (best > 0) bestBadge(ctx, w - 26, h - 98, `BEST ${grouped(best)}`, 19, 'right');
	} else upright(ctx, view, (w, h, small) => {
		within(ctx, w / 2, h * 0.032, 0.60 * Math.min(1, h / 1125), () => titleLogo(ctx, time, 'center'));
		ctx.fillStyle = blend(ctx, 0, 0, h, [[0.66, 'rgba(8,3,28,0)'], [0.74, 'rgba(8,3,28,0.80)'], [1, 'rgba(8,3,28,0.94)']]);
		ctx.fillRect(0, h * 0.66, w, h * 0.34);
		rules(ctx, w / 2, 27, h * 0.710, 'center');
		startButton(ctx, w / 2 - 210, h * 0.820, 420, 'TAP TO START', time);
		const tapHelp = 'AT EDGE: TAP AGAIN TO FEED';
		drawText(ctx, tapHelp, w / 2, h * 0.908, fitSize(tapHelp, 23, w - 34), { align: 'center', color: OWL, edge: INK });
		drawText(ctx, 'TAP SIDES   ↑↑ FLY   ↓ SLIDE', w / 2, h * 0.938, small, { align: 'center', color: QUIET, edge: INK });
		if (best > 0) bestBadge(ctx, w / 2, h * 0.965, `BEST ${grouped(best)}`, 16, 'center');
	});
}

/** A short upright screen gets the same page, only smaller: words must not cover the faces. small: a size that stays readable then. */
function upright(ctx, { w, h }, paint) {
	const k = Math.min(1, h / 1000);
	within(ctx, 0, 0, k, () => paint(w / k, h / k, Math.min(17, 13 / k)));
}

/** The whole game in three short shouts, each in the colour it has on the street: owls mint, blue boxes blue. */
function rules(ctx, x, size, y, align) {
	[['FEED 4 OWLS.', OWL], ['FLY WITH THEM!', '#ffffff'], ['DIVE: SMASH!', RUSH]].forEach(([text, color], i) => {
		const top = y + i * size * 1.3;
		drawText(ctx, text, x, top, size, { face: 'blade', lean: 0.12, color, align, edge: INK });
	});
}

function bestBadge(ctx, x, y, text, baseSize, align) {
	const size = fitSize(text, baseSize, 260);
	const tw = textWidth(text, size);
	const padX = 14;
	const w = tw + padX * 2 + 16;
	const h = size + 14;
	const left = align === 'right' ? x - w : align === 'center' ? x - w / 2 : x;
	const top = y - 4;
	ctx.save();
	// Offset pink ghost outline gives the personal-best tag a crisp corporate sticker look.
	ctx.strokeStyle = 'rgba(255,79,216,0.45)';
	ctx.lineWidth = snapWidth(ctx, 1.5);
	poly(ctx, [[left + 11, top + 3], [left + w + 3, top + 3], [left + w + 3, top + h - 6], [left + w - 5, top + h + 3], [left + 3, top + h + 3], [left + 3, top + 11]], ctx.lineWidth);
	ctx.stroke();
	ctx.fillStyle = PLATE;
	ctx.strokeStyle = SNACK;
	ctx.lineWidth = snapWidth(ctx, 2);
	poly(ctx, [[left + 8, top], [left + w, top], [left + w, top + h - 8], [left + w - 8, top + h], [left, top + h], [left, top + 8]], ctx.lineWidth);
	ctx.fill();
	ctx.stroke();
	slant(ctx, left + 7, top + 5, 5, h - 10, SNACK);
	drawText(ctx, text, left + padX + 8, top + (h - size) / 2, size, { color: SNACK, edge: INK });
	ctx.restore();
}

function within(ctx, x, y, size, paint) {
	ctx.save();
	ctx.translate(x, y);
	ctx.scale(size, size);
	paint();
	ctx.restore();
}

function titleLogo(ctx, time, align) {
	drawLogo(ctx, time, align);
	const wide = textWidth('60-SECOND SNACK DELIVERY', 25, { gap: 2.4 });
	const from = align === 'center' ? -wide / 2 : 22;
	slant(ctx, from - 22, 346, wide + 44, 46, SNACK);
	for (let i = 0; i < 3; i++) slant(ctx, from + wide + 34 + i * 20, 346, 11, 46, SNACK);
	drawText(ctx, '60-SECOND SNACK DELIVERY', from, 357, 25, { color: '#2a0a3c', gap: 2.4 });
}

/** busy: big words are up under the clock. */
export function drawGameplayHud(ctx, view, run, feel, busy) {
	const { w, h, wide } = view;
	const left = RUN_SECONDS - run.time;
	const k = wide ? Math.min(1, w / 1180) : 0.56;
	const m = wide ? 26 : 14;
	const top = wide ? 22 : 16;

	// The top panels are a little smaller: the street begins right under them.
	const t = wide ? k * 0.86 : k;
	const sideW = (wide ? 330 : 300) * t;
	scoreModule(ctx, m, top, sideW, 112 * t, t, wide, run, feel);

	const clockW = (wide ? 304 : 246) * t;
	clockCore(ctx, w / 2 - clockW / 2, top, clockW, 150 * t, t, left, run);

	const cx = w - m - sideW;
	comboModule(ctx, cx, top, sideW, 112 * t, t, wide, run, feel);

	const turboW = wide ? 256 * k : 204;
	const turboH = wide ? 56 * k : 34;
	const turboX = wide ? w - m - turboW : w / 2 + 6;
	const turboY = h - (wide ? 82 * k : 96);
	carriedBoxes(ctx, w, h, wide, k, m, run, busy);
	turboMeter(ctx, turboX, turboY, turboW, turboH, run);
	crewMeter(ctx, wide ? m + 306 * k : w / 2 - 210, turboY, wide ? 232 * k : 204, turboH, run);
}

/** The plate a lesson has under the clock of a wide page. */
function plateUnderClock(ctx, text, w) {
	const k = Math.min(1, w / 1180);
	const around = 44 * k + 12;
	const size = fitSize(text, 27 * k, w * 0.5 - around);
	return { size, width: textWidth(text, size) + around, height: size + 18 * k, y: 22 + 141 * k };
}

/**
 * The hazard in his lane is counted down over its head, with what the last moment pays. When that moment comes,
 * a big word beside it says where to go. onPage: where a point of the street is. busy: other big words are up, and only
 * that last word may take their place.
 */
export function drawDanger(ctx, view, run, onPage, busy) {
	const danger = dangerAhead(run);
	if (!danger || (busy && !danger.now)) return false;
	const { w, h, wide } = view;
	const { thing, left, now, lanes, then, points } = danger;
	const way = Math.sign(lanes);
	const lane = nearestLane(thing, run.lane);
	const ahead = thing.at - run.distance;
	const high = thing.kind === 'truck' ? 3.6 : 2.7;
	const k = wide ? 1 : 0.72;
	ctx.save();
	const lesson = now ? null : whatToSay(run, wide);
	if (wide && lesson?.now) {
		// The lesson has the place under the clock: the seconds stand beside it, so that the hazard's face stays free.
		const plate = plateUnderClock(ctx, lesson.text, w);
		const size = plate.height * 0.74;
		const chip = textWidth('0.0', size, { face: 'blade' }) + plate.height * 0.58;
		const x = (w - plate.width) / 2 - chip - 10;
		ctx.globalAlpha = Math.min(1, (1.1 - left) * 7);
		slant(ctx, x, plate.y, chip, plate.height, RED);
		drawText(ctx, left.toFixed(1), x + chip / 2, plate.y + plate.height * 0.13, size, { face: 'blade', align: 'center', lean: 0.12 });
	} else if (!now) {
		const size = 46 * k;
		const small = 25 * k;
		const compact = lesson?.action;
		const reserve = lesson?.now && (compact || run.crew === CREW);
		const [text, stake] = [left.toFixed(1), points ? `LATE DODGE +${grouped(points)}` : then ? `GO ${way < 0 ? '←' : '→'}, THEN ${MOVES[then]}` : 'TWO LANES OVER!'];
		const first = textWidth(text, size, { face: 'blade' });
		const half = compact ? first / 2 + 18 * k : (first + textWidth(stake, small) + 62 * k) / 2;
		const [px, py] = onPage([lane * LANE_WIDTH, ahead, high]);
		const x = Math.max(half + 12, Math.min(w - half - 12, px));
		const y = Math.max(wide ? 160 : reserve ? 158 : 112, py - 72 * k);
		ctx.globalAlpha = Math.min(1, (1.1 - left) * 7);
		slant(ctx, x - half, y, half * 2, 62 * k, 'rgba(30,2,20,0.86)');
		slant(ctx, x - half, y, first + 36 * k, 62 * k, RED);
		drawText(ctx, text, x - half + 18 * k, y + 8 * k, size, { face: 'blade', lean: 0.12 });
		if (!compact) drawText(ctx, stake, x + half - 14 * k, y + 19 * k, small, { align: 'right', color: SNACK, edge: INK });
	} else {
		const size = 64 * k;
		const arrows = (way < 0 ? '←' : '→').repeat(Math.abs(lanes));
		const text = way < 0 ? `${arrows} DODGE!` : `DODGE! ${arrows}`;
		const stake = points ? `+${grouped(points)}` : then ? `THEN ${MOVES[then].split(' ')[0]}!` : 'GO NOW!';
		const clock = left.toFixed(1);
		const chip = textWidth(clock, 36 * k, { face: 'blade' }) + 26 * k;
		const row = (chip + 16 * k + textWidth(stake, 36 * k, { face: 'blade' })) / 2;
		const half = Math.max(textWidth(text, size, { face: 'blade' }) / 2, row) + 24 * k;
		// Beside the hazard, over the road he should take: that road is empty. An upright page has its room above.
		const [px, py] = onPage([(lane + way * 0.55) * LANE_WIDTH, ahead, wide ? high * 0.62 : high]);
		const x = Math.max(half + 12, Math.min(w - half - 12, px + way * half));
		const y = Math.max(wide ? 170 : 122, Math.min(h * 0.5, wide ? py - 60 : py - size - 78 * k));
		slant(ctx, x - half, y - 12 * k, half * 2, size + 70 * k, 'rgba(30,2,20,0.80)');
		slant(ctx, x - half, y - 12 * k, 8 * k, size + 70 * k, RED);
		drawText(ctx, text, x, y, size, { face: 'blade', align: 'center', lean: 0.12, edge: INK });
		slant(ctx, x - row, y + size + 9 * k, chip, 44 * k, RED);
		drawText(ctx, clock, x - row + chip / 2, y + size + 13 * k, 36 * k, { face: 'blade', align: 'center', lean: 0.12 });
		drawText(ctx, stake, x + row, y + size + 13 * k, 36 * k, { face: 'blade', align: 'right', lean: 0.12, color: SNACK, edge: INK });
	}
	ctx.restore();
	return now;
}

/** Top-left manifest ledger: notched top step, vertical spine bar, dual-tone border and micro-barcode. */
function scoreModule(ctx, x, y, w, h, k, wide, run, feel) {
	const hot = feel.scorePop > 0.2;
	const edge = hot ? CYAN : '#757dd0';
	const c = 16 * k;
	const stepX = x + w * 0.44;
	const stepH = 7 * k;
	const pts = [
		[x, y], [stepX, y], [stepX + stepH, y + stepH], [x + w, y + stepH],
		[x + w, y + h - c], [x + w - c, y + h], [x, y + h],
	];
	ctx.save();
	// Offset dual-tone magenta hairline behind the dark terminal backing.
	ctx.strokeStyle = hot ? 'rgba(255,79,216,0.58)' : 'rgba(255,79,216,0.28)';
	ctx.lineWidth = snapWidth(ctx, 1.6);
	poly(ctx, pts.map(([px, py]) => [px + 3 * k, py + 3 * k]), ctx.lineWidth);
	ctx.stroke();

	ctx.fillStyle = PLATE;
	ctx.strokeStyle = edge;
	ctx.lineWidth = snapWidth(ctx, 2.2);
	poly(ctx, pts, ctx.lineWidth);
	ctx.fill();
	ctx.stroke();

	// Left docking spine and subtle top-right micro-barcode.
	ctx.fillStyle = hot ? CYAN : PINK;
	fillSnapRect(ctx, x, y + 6 * k, 5 * k, h - 12 * k);
	barcode(ctx, x + w - 42 * k, y + 14 * k, 28 * k, 12 * k, MUTED);

	drawText(ctx, 'SCORE', x + 18 * k, y + 14 * k, 18 * k, { color: hot ? CYAN : QUIET });
	// Faint ledger rule under the header.
	ctx.fillStyle = 'rgba(55,230,255,0.24)';
	fillSnapRect(ctx, x + 18 * k, y + 38 * k, w - 34 * k, Math.max(1, 1.5 * k));

	const scoreText = grouped(scoreOf(run));
	const pop = 1 + feel.scorePop * 0.1;
	const maxSize = (wide ? 44 : 38) * k * pop;
	const size = fitSize(scoreText, maxSize, w - 36 * k, { face: 'blade' });
	drawText(ctx, scoreText, x + 20 * k, y + 48 * k + (maxSize - size) * 0.4, size, { face: 'blade' });
	ctx.restore();
}

/** Top-center terminal core: symmetrical cockpit chamfer, calibration ticks and wing brackets. */
function clockCore(ctx, x, y, w, h, k, left, run) {
	const urgent = run.level.sprint;
	const accent = urgent ? SNACK : CYAN;
	const color = urgent ? SNACK : '#ffffff';
	const cTop = 14 * k;
	const cBot = 24 * k;
	const mid = x + w / 2;
	const pts = [
		[x + cTop, y], [x + w - cTop, y], [x + w, y + cTop],
		[x + w, y + h - cBot], [x + w - cBot, y + h], [x + cBot, y + h], [x, y + h - cBot], [x, y + cTop],
	];
	ctx.save();
	// Offset dual-tone bottom rim accentuates the central chronometer silhouette.
	ctx.strokeStyle = urgent ? 'rgba(255,79,216,0.55)' : 'rgba(255,79,216,0.34)';
	ctx.lineWidth = snapWidth(ctx, 1.8);
	strokePolyline(ctx, [[x + cBot + 4 * k, y + h + 4 * k], [x + w - cBot - 4 * k, y + h + 4 * k]], ctx.lineWidth);

	const mainW = snapWidth(ctx, 2.4);
	ctx.fillStyle = PLATE;
	poly(ctx, pts, mainW);
	ctx.fill();

	// Broken perimeter frame: crisp top bar + heavy lower-corner brackets.
	ctx.strokeStyle = accent;
	ctx.lineWidth = mainW;
	strokePolyline(ctx, [[x + cTop, y], [x + w - cTop, y]], mainW);
	strokePolyline(ctx, [
		[x, y + h - cBot - 18 * k], [x, y + h - cBot], [x + cBot, y + h],
		[x + w - cBot, y + h], [x + w, y + h - cBot], [x + w, y + h - cBot - 18 * k],
	], mainW);

	// Subtle side wing brackets outside the core that pulse slowly during the final sprint (< 1.5 Hz).
	const pulse = urgent ? 0.55 + 0.45 * Math.sin(run.time * 6.2) : 0.7;
	ctx.strokeStyle = accent;
	ctx.globalAlpha = pulse;
	ctx.lineWidth = snapWidth(ctx, 2.5);
	for (const s of [-1, 1]) {
		const bx = mid + s * (w / 2 + 5 * k);
		strokePolyline(ctx, [
			[bx - s * 4 * k, y + 24 * k], [bx, y + 28 * k], [bx, y + h - 38 * k], [bx - s * 4 * k, y + h - 34 * k],
		], ctx.lineWidth);
	}
	ctx.globalAlpha = 1;

	// Fine top-edge calibration ruler ticks.
	ctx.fillStyle = 'rgba(55,230,255,0.34)';
	const ticks = 11;
	for (let i = 0; i < ticks; i++) {
		const tx = x + 28 * k + ((w - 56 * k) * i) / (ticks - 1);
		const tall = i % 5 === 0 ? 7 * k : 4 * k;
		fillSnapRect(ctx, tx - 1, y + 3 * k, 2, tall);
	}

	const beat = urgent ? 1 + 0.09 * (1 - (run.time % 1)) : 1;
	drawDigits(ctx, String(Math.ceil(left)).padStart(2, '0'), mid, y + 18 * k - 36 * k * (beat - 1), 68 * k * beat, { color, align: 'center', glow: urgent ? 0.3 : 0.22 });
	districtBar(ctx, x + 22 * k, y + 102 * k, w - 44 * k, 11 * k, run.time);

	const label = urgent ? 'FINAL SPRINT x2' : `LEVEL ${run.level.index + 1}`;
	const labelSize = fitSize(label, 17 * k, w - 62 * k);
	drawText(ctx, label, mid, y + 122 * k + (17 * k - labelSize) * 0.4, labelSize, { color: urgent ? SNACK : QUIET, align: 'center' });
	ctx.restore();
}

/** Top-right stepped gear gauge: ascending charge pips, slanted right dock and popped multiplier. */
function comboModule(ctx, x, y, w, h, k, wide, run, feel) {
	const maxed = run.combo >= MAX_COMBO;
	const active = run.combo > 0;
	const hot = maxed ? SNACK : OWL;
	const c = 18 * k;
	const lean = 10 * k;
	const pts = [
		[x + c, y], [x + w, y], [x + w - lean, y + h], [x, y + h], [x, y + c],
	];
	ctx.save();
	// Offset cyan hairline behind the stepped gauge.
	ctx.strokeStyle = active ? 'rgba(55,230,255,0.48)' : 'rgba(55,230,255,0.22)';
	ctx.lineWidth = snapWidth(ctx, 1.6);
	poly(ctx, pts.map(([px, py]) => [px - 3 * k, py + 3 * k]), ctx.lineWidth);
	ctx.stroke();

	ctx.fillStyle = PLATE;
	ctx.strokeStyle = active ? hot : '#757dd0';
	ctx.lineWidth = snapWidth(ctx, 2.2);
	poly(ctx, pts, ctx.lineWidth);
	ctx.fill();
	ctx.stroke();

	// Heavy slanted stripe on the right rim.
	slant(ctx, x + w - 9 * k, y + 6 * k, 5 * k, h - 12 * k, active ? hot : PINK);

	const comboLabelW = drawText(ctx, 'COMBO', x + 20 * k, y + 14 * k, 18 * k, { color: maxed ? SNACK : QUIET });
	if (maxed) {
		const bx = x + 28 * k + comboLabelW;
		const bw = textWidth('MAX', 13 * k) + 18 * k;
		slant(ctx, bx, y + 12 * k, bw, 22 * k, SNACK);
		drawText(ctx, 'MAX', bx + bw / 2, y + 17 * k, 13 * k, { color: '#2a0a3c', align: 'center' });
	}

	// Ascending tachometer charge pips: each tier steps taller from left to right.
	const pipGap = 14 * k;
	const pipBaseY = y + h - 16 * k;
	for (let i = 0; i < MAX_COMBO; i++) {
		const pipH = (16 + i * 2.6) * k;
		const lit = i < run.combo;
		slant(ctx, x + 20 * k + i * pipGap, pipBaseY - pipH, 9.5 * k, pipH, lit ? hot : 'rgba(255,255,255,0.16)');
	}

	const swell = 1 + feel.comboPop * 0.26;
	const times = multiplier(run);
	const multText = `x${times}`;
	const maxMultW = Math.max(76 * k, w - (26 + MAX_COMBO * 14 + 28) * k);
	const baseTall = times > 9 ? (wide ? 48 : 42) : 60;
	const size = fitSize(multText, baseTall * k * swell, maxMultW, { face: 'blade' });
	const mx = x + w - 24 * k;
	const my = y + (56 * k) - size * 0.46;
	if (feel.comboPop > 0.15) {
		ctx.globalAlpha = feel.comboPop * 0.55;
		drawText(ctx, multText, mx + 4 * k, my + 2 * k, size, { face: 'blade', color: PINK, align: 'right', lean: 0.16 });
		ctx.globalAlpha = 1;
	}
	drawText(ctx, multText, mx, my, size, { face: 'blade', color: active ? hot : '#d8d0f5', align: 'right', lean: 0.16 });
	ctx.restore();
}

/** Four little owl masks turn into a draining flight timer when the crew lifts off. */
function crewMeter(ctx, x, y, width, h, run) {
	const ready = canLift(run);
	const label = run.aloft ? 'FLY' : ready ? '↑↑' : 'OWLS';
	const ink = ready ? INK : OWL;
	const u = h / 40;
	ctx.save();
	ctx.strokeStyle = ready || run.aloft ? OWL : '#757dd0';
	ctx.lineWidth = snapWidth(ctx, 2);
	cutPath(ctx, x, y, width, h, 8 * u, ctx.lineWidth);
	ctx.fillStyle = ready ? OWL : PLATE;
	ctx.fill();
	ctx.stroke();
	const size = (ready ? 19 : 14) * u;
	drawText(ctx, label, x + 10 * u, y + (h - size) / 2, size, { color: ink });
	const left = x + 72 * u;
	const step = (width - 80 * u) / CREW;
	for (let i = 0; i < CREW; i++) {
		const cx = left + step * (i + 0.5);
		const cy = y + h * 0.5;
		const r = Math.min(11 * u, step * 0.41);
		if (run.aloft) {
			const fill = Math.max(0, Math.min(1, CREW * run.lift / LIFT_SECONDS - i));
			ctx.fillStyle = '#464057';
			fillSnapRect(ctx, cx - r, cy - r, 2 * r, 2 * r);
			ctx.fillStyle = OWL;
			if (fill > 0) fillSnapRect(ctx, cx - r, cy - r, 2 * r * fill, 2 * r);
			continue;
		}
		ctx.fillStyle = i < run.crew ? ink : '#514c70';
		poly(ctx, [[cx - r, cy - r], [cx, cy - r * 0.55], [cx + r, cy - r], [cx + r, cy + r * 0.43], [cx, cy + r], [cx - r, cy + r * 0.43]]);
		ctx.fill();
		ctx.fillStyle = ready ? OWL : INK;
		for (const side of [-1, 1]) fillSnapRect(ctx, cx + side * r * 0.43 - r * 0.2, cy - r * 0.2, r * 0.4, r * 0.4);
	}
	ctx.restore();
}

/** Forward-pointing thruster capacitor: three intake cells merge into a burning afterburner bar during turbo. */
function turboMeter(ctx, x, y, width, tall, run) {
	const on = run.turbo > 0;
	const readySoon = !on && run.charge === TURBO_CHARGE - 1;
	const edge = on || readySoon ? RUSH : '#757dd0';
	const nose = Math.min(18, tall * 0.38);
	const pts = [
		[x + 8, y], [x + width - nose, y], [x + width, y + tall * 0.5],
		[x + width - nose, y + tall], [x, y + tall], [x, y + 8],
	];
	ctx.save();
	ctx.strokeStyle = on ? 'rgba(55,230,255,0.55)' : 'rgba(255,79,216,0.28)';
	ctx.lineWidth = snapWidth(ctx, 1.5);
	poly(ctx, pts.map(([px, py]) => [px + 3, py + 3]), ctx.lineWidth);
	ctx.stroke();

	ctx.fillStyle = PLATE;
	ctx.strokeStyle = edge;
	ctx.lineWidth = snapWidth(ctx, 2.2);
	poly(ctx, pts, ctx.lineWidth);
	ctx.fill();
	ctx.stroke();

	// Twin thruster intake ticks on the left face.
	ctx.fillStyle = on ? '#eaf6ff' : edge;
	fillSnapRect(ctx, x + 4, y + tall * 0.28, 3, tall * 0.18);
	fillSnapRect(ctx, x + 4, y + tall * 0.56, 3, tall * 0.18);

	const labelSize = fitSize('TURBO', tall * 0.33, width * 0.36);
	const labelW = drawText(ctx, 'TURBO', x + 13, y + (tall - labelSize) / 2, labelSize, { color: on ? RUSH : QUIET });
	const from = x + 13 + labelW + 10;
	const span = Math.max(48, x + width - nose - 6 - from);
	const barY = y + tall * 0.24;
	const barH = tall * 0.52;

	if (on) {
		const share = Math.max(0, Math.min(1, run.turbo / TURBO_SECONDS));
		slant(ctx, from, barY, span, barH, 'rgba(106,184,255,0.20)');
		const fillW = span * share;
		if (fillW > 2) {
			slant(ctx, from, barY, fillW, barH, '#eaf6ff');
			// Slow forward-drifting cyan energy ticks inside the active thruster bar (< 1.5 Hz).
			ctx.save();
			ctx.beginPath();
			ctx.rect(from, barY, fillW, barH);
			ctx.clip();
			const step = 16;
			const shift = ((run.time * 24) % step);
			for (let sx = from - step + shift; sx < from + fillW + step; sx += step) {
				slant(ctx, sx, barY, 5, barH, 'rgba(55,230,255,0.55)');
			}
			ctx.restore();
		}
	} else {
		const gap = 5;
		const cellW = (span - gap * (TURBO_CHARGE - 1)) / TURBO_CHARGE;
		for (let i = 0; i < TURBO_CHARGE; i++) {
			const cx = from + i * (cellW + gap);
			const charged = i < run.charge;
			slant(ctx, cx, barY, cellW, barH, charged ? RUSH : 'rgba(255,255,255,0.16)');
			if (charged) slant(ctx, cx + cellW - 4, barY, 3, barH, '#eaf6ff');
		}
	}
	ctx.restore();
}

/** Insulated delivery-bag compartment tray with five slotted cells plus the live dispatch prompt ticker. */
function carriedBoxes(ctx, w, h, wide, k, m, run, busy) {
	const size = wide ? 44 * k : 30;
	const step = size * 1.22;
	const x = wide ? m + 16 * k : w / 2 - step * 2.5;
	const y = h - (wide ? 40 * k : 26);
	const tabW = wide ? 16 * k : 10;
	const trayX = x - tabW;
	const trayY = y - size * 0.96;
	const trayW = step * MAX_BOXES + tabW + 12 * (wide ? k : 1);
	const trayH = size * 1.26;
	const full = run.boxes === MAX_BOXES;
	const edge = full ? SNACK : '#757dd0';

	ctx.save();
	// Recessed open-top cargo bay silhouette with notched lower corners.
	const c = 10 * (wide ? k : 1);
	const pts = [
		[trayX, trayY], [trayX + trayW - c, trayY], [trayX + trayW, trayY + c],
		[trayX + trayW, trayY + trayH], [trayX + c, trayY + trayH], [trayX, trayY + trayH - c],
	];
	const frameW = snapWidth(ctx, 2.2);
	ctx.fillStyle = PLATE;
	poly(ctx, pts, frameW);
	ctx.fill();

	// Broken frame: open along the upper loading edge, solid side and bottom cradle.
	ctx.strokeStyle = edge;
	ctx.lineWidth = frameW;
	strokePolyline(ctx, [
		[trayX, trayY + trayH * 0.25], [trayX, trayY + trayH - c], [trayX + c, trayY + trayH],
		[trayX + trayW, trayY + trayH], [trayX + trayW, trayY + c], [trayX + trayW - c, trayY],
	], frameW);

	// Left cargo-latch stripe with subtle diagonal corporate stripes.
	ctx.fillStyle = full ? SNACK : CYAN;
	fillSnapRect(ctx, trayX, trayY + 4, Math.max(3, 4 * (wide ? k : 1)), trayH - c - 6);

	// Five individual backpack compartment dividers and slot indicator dots.
	for (let i = 0; i < MAX_BOXES; i++) {
		const slotX = x + step * i;
		if (i > 0) {
			ctx.fillStyle = 'rgba(185,192,240,0.18)';
			fillSnapRect(ctx, slotX - 2, trayY + 6, 1.5, trayH - 12);
		}
		ctx.fillStyle = i < run.boxes ? SNACK : 'rgba(255,255,255,0.18)';
		fillSnapRect(ctx, slotX + step * 0.5 - 6, trayY + trayH - 4, 12, 2.5);
		ctx.save();
		ctx.translate(slotX + step * 0.5 - 2 * (wide ? k : 1), y - 2);
		ctx.globalAlpha = i < run.boxes ? 1 : 0.16;
		snackBox(ctx, size * 0.88, size * 0.58);
		ctx.restore();
	}
	ctx.restore();

	const lesson = whatToSay(run, wide);
	if (lesson) {
		const { text, color, now, action } = lesson;
		// What he must do right now stands under the clock, where he is looking; reminders wait above the cargo. Both stay clear of the board.
		const urgent = !busy && now && (wide || action || run.crew === CREW);
		const plate = wide && urgent ? plateUnderClock(ctx, text, w) : null;
		const avail = wide ? Math.min(w * 0.32, 398 * k) : w - 32;
		const padX = wide ? 22 * k : 15;
		const fontSize = plate?.size ?? fitSize(text, wide ? 21 * k : action ? 22 : 15.5, avail - padX * 2 - 12);
		const pillW = plate?.width ?? Math.min(avail, textWidth(text, fontSize) + padX * 2 + 12);
		const pillH = plate?.height ?? fontSize + (wide ? 18 * k : 14);
		const pillX = wide && !urgent ? trayX : (w - pillW) / 2;
		const mid = pillX + pillW / 2;
		const pillY = urgent ? plate?.y ?? 112 : wide ? trayY - 12 * k - pillH : h - 104 - pillH;
		const cut = Math.min(11, pillH * 0.28);

		ctx.save();
		const pillStroke = snapWidth(ctx, 2.2);
		ctx.fillStyle = action ? color : 'rgba(10,4,32,0.86)';
		cutPath(ctx, pillX, pillY, pillW, pillH, cut, pillStroke);
		ctx.fill();

		// Broken dispatch brackets on left and right ends with a thin horizontal rail.
		ctx.strokeStyle = color;
		ctx.lineWidth = pillStroke;
		strokePolyline(ctx, [
			[pillX + cut + 14, pillY], [pillX + cut, pillY], [pillX, pillY + cut], [pillX, pillY + pillH], [pillX + 18, pillY + pillH],
		], pillStroke);
		strokePolyline(ctx, [
			[pillX + pillW - 18, pillY], [pillX + pillW, pillY], [pillX + pillW, pillY + pillH - cut], [pillX + pillW - cut, pillY + pillH], [pillX + pillW - cut - 14, pillY + pillH],
		], pillStroke);

		// Small calm status diamond on the left edge (< 1.5 Hz).
		const dSize = Math.max(4, pillH * 0.14);
		const dx = pillX + padX * 0.62;
		const dy = pillY + pillH / 2;
		ctx.fillStyle = action ? INK : color;
		ctx.globalAlpha = action ? 1 : 0.65 + 0.35 * Math.sin(run.time * 5.0);
		poly(ctx, [[dx, dy - dSize], [dx + dSize, dy], [dx, dy + dSize], [dx - dSize, dy]]);
		ctx.fill();
		ctx.globalAlpha = 1;

		drawText(ctx, text, mid + 4, pillY + (pillH - fontSize) / 2, fontSize, { color: action ? INK : color, align: 'center', edge: action ? undefined : INK });
		ctx.restore();
	}
}

const MOVES = { jump: 'JUMP ↑', slide: 'SLIDE ↓', round: 'DODGE' };

// Track lessons separately from the run. Repeated HUD and effects passes share one observation.
const lessons = new WeakMap();
function practice(run) {
	let p = lessons.get(run);
	if (!p || p.time > run.time) {
		p = { time: -1, jump: 0, slide: 0, crashes: 0, flight: 0, feedUntil: -1, grabUntil: -1 };
		lessons.set(run, p);
	}
	if (p.time === run.time) return p;
	const dt = p.time < 0 ? 0 : Math.min(0.05, run.time - p.time);
	p.time = run.time;
	if (p.crashes !== run.crashes) {
		const hit = run.things.find((h) => h.kind === run.bumps.at(-1) && h.smashed !== undefined && run.time - h.smashed < 0.2);
		if (hit?.way) p[hit.way] = Math.min(1, p[hit.way]);
		p.crashes = run.crashes;
		p.last = null;
	}
	if (run.crew < CREW) p.flight = 0;
	const next = run.things.find((h) => h.length !== undefined && !h.done && !h.ghost && h.at > run.distance && bars(h, run.lane));
	p.next = next;
	p.left = next ? (next.at - run.distance) / run.speed : Infinity;
	// A series has its own cues. Count only solo obstacles actually cleared with this move.
	if (next?.way && !next.series && !run.aloft && !run.turbo && !run.safe && p.left < 0.12 && p.last !== next.at) {
		if (next.way === 'jump' ? run.y > 0.7 : run.slide > 0) {
			p[next.way]++;
			p.last = next.at;
		}
	}
	p.moves = movesAhead(run);
	p.clear = canLift(run) && !p.moves.length && !run.things.some((h) => h.length !== undefined && !h.done && !h.ghost && h.way !== 'jump' && bars(h, run.lane) && h.at + h.length > run.distance && h.at < run.distance + run.speed * TAKE_OFF_SECONDS);
	if (p.clear) p.flight += dt;
	return p;
}

export function quietWords(run, wide) {
	return !!dangerAhead(run)?.now || !!whatToSay(run, wide)?.action;
}

/** Preview a sequence with arrows. Only the step due now gets a solid key. */
export function whatToSay(run, wide) {
	const p = practice(run);
	const say = (lesson, now, action = false) => lesson && { text: lesson[0], color: lesson[1], now, action };
	if (run.aloft) return !run.diving && !run.dives && run.y > 0.7 ? say([wide ? '↓ DIVE' : 'SWIPE ↓ TO DIVE', OWL], run.lifts === 1, true) : null;
	const learned = run.handFed || run.perfects > 0;
	if (run.turbo > 0) return say(howToSmash(run, learned), false);
	if (run.stun > 0 || dangerAhead(run)?.now) return null;

	const guided = !run.lifts && run.time < LAST_LESSON;
	// A struggling rider gets a short refresher after the first flight.
	const throwingLesson = guided || (run.lifts === 1 && run.crashes >= 2 && run.fed < 9) || (!run.perfects && run.fed < 8 && run.rushes < TURBO_CHARGE);
	const airborne = run.vy > 0 || run.y > 0.7;
	const { next, left } = p;
	const way = next?.way;
	const moves = p.moves;
	const takeOff = guided && p.clear && (p.flight < 3 || (airborne && p.flight < 3.5));
	if (way && left > run.safe && left <= ACT_SECONDS) {
		const lifting = (run.vy > 0 && left < 0.34) || (run.y > 0.7 && left < 0.12);
		const done = way === 'jump' ? lifting : run.slide >= left;
		if (!done && run.wish !== way && (next.series || p[way] < 2)) return say([MOVES[way], '#ffffff'], true, true);
	}
	if (moves.length) {
		if (left > 0.95 || left < 0.18 || (left <= ACT_SECONDS && way)) return null;
		// Later steps are too close together for another preview.
		if (!next?.series || next.step > 0 || !next.way || next.series.ways.length < 2) return null;
		const keys = next.series.ways.map((m) => m === 'jump' ? '↑' : m === 'slide' ? '↓' : 'DODGE');
		return say(['NEXT  ' + keys.join('  '), QUIET], true);
	}
	if (takeOff) {
		if (airborne) return say([wide ? '↑ AGAIN TO FLY' : 'SWIPE ↑ AGAIN', OWL], true, true);
		return say([wide ? 'JUMP ↑ THEN ↑ TO FLY' : 'SWIPE ↑ TWICE TO FLY', OWL], true);
	}
	// Leave space for an approaching road cue before opening a reminder.
	const room = !run.flights.length && left > (next?.series ? 1.85 : 0.9);
	if ((throwingLesson && run.crew < CREW) || !learned) {
		const lesson = howToThrow(run, wide, learned, throwingLesson);
		if (lesson) {
			if (!run.boxes && run.time > p.grabUntil) {
				if (!room || run.things.some((h) => h.kind === 'box' && !h.done && h.lane === run.lane && h.at < run.distance + run.speed * 0.4)) return null;
				p.grabUntil = run.time + 0.38;
			}
			const throwing = lesson[0].startsWith('NOW!');
			if (throwing && way && left > run.safe && left < ACT_SECONDS && !airborne && !run.slide) return null;
			return say(lesson, guided || !learned, throwing);
		}
	}
	if (!learned) return null;
	if (guided && run.crew < CREW && run.boxes) {
		const owl = nextOwl(run);
		if (run.time > p.feedUntil) {
			if (!room || (owl && owl.seconds < (owl.side === run.lane ? 2.06 : 3.4))) return null;
			p.feedUntil = run.time + 0.38;
		}
		return say(['FEED ' + (CREW - run.crew) + ' MORE TO FLY', OWL], false);
	}
	if (run.safe <= 0 && run.rushes < TURBO_CHARGE && run.time < 34 && run.time % 8 < 2) return say(['GRAB ' + (TURBO_CHARGE - run.charge) + ' BLUE FOR TURBO', RUSH], false);
	return null;
}

/** Later than this the owls carry nobody any more. */
const LAST_LESSON = RUN_SECONDS - LIFT_SECONDS - 0.8;
/** So near, a hazard needs its key now. */
const ACT_SECONDS = 0.5;
/** Time to read, to jump, to read again and to be up. */
const TAKE_OFF_SECONDS = 1.1;

/** A lane counts as free when there is time to read, to move over and to meet what stands behind. */
const CLEAR_SECONDS = 0.95;
/** A delivered hand throw unlocks timing practice. Automatic throws never skip the lesson. */
function howToThrow(run, wide, learned, guided = !learned) {
	// While the first good throw is in the air, nothing but the next throw is worth a word.
	const flying = !learned && run.flights.some(({ short }) => !short);
	if (flying && !run.boxes) return null;
	if (!run.boxes) return guided ? ['GRAB THE GOLD BOXES', SNACK] : null;
	const owl = nextOwl(run);
	if (!owl || owl.seconds > 3.0) return null;
	const [key, name] = owl.side < 0 ? ['←', 'LEFT'] : ['→', 'RIGHT'];
	if (run.lane !== owl.side) {
		// Never into something: the lane beside him must be free first.
		const lane = run.lane + owl.side;
		const shut = run.things.some((thing) => thing.length !== undefined && !thing.done && bars(thing, lane) && thing.at + thing.length > run.distance - 1 && thing.at < run.distance + run.speed * CLEAR_SECONDS);
		return !guided || shut || flying ? null : [wide ? 'GO ' + name + ' ' + key : 'TAP ' + name, OWL];
	}
	const left = owl.seconds - AIM;
	if (learned && left > 1.3) return null;
	// Up to the first flight a throw need only arrive: the moment is as long as an owl can still be fed.
	// Leave a small margin before the window passes at 0.04 s.
	const [from, to] = guided ? [0.25, -0.31] : [0.2, -0.075];
	if (left > from) {
		if (flying) return null;
		if (!learned) return [wide ? key + ' AGAIN WHEN IT LOCKS' : 'TAP ' + name + ' AGAIN ON LOCK', OWL];
		return [wide ? key + ' WHEN IT LOCKS' : 'TAP ' + name + ' AS IT LOCKS', OWL];
	}
	if (left < to) return null;
	const action = wide ? key : 'TAP ' + name;
	return ['NOW! ' + action + (learned ? '' : ' AGAIN'), '#ffffff'];
}

/** A turbo catches and feeds by itself, but he must be steered into the hazards. */
function howToSmash(run, learned) {
	const next = nextToSmash(run);
	if (!next || bars(next, run.lane)) return learned ? null : ['TURBO: SMASH!', RUSH];
	return [`SMASH IT: GO ${nearestLane(next, run.lane) < run.lane ? '←' : '→'}`, RUSH];
}

function districtBar(ctx, x, y, w, h, time) {
	const cells = DISTRICTS.length;
	const gap = 5;
	const cell = (w - gap * (cells - 1)) / cells;
	for (let i = 0; i < cells; i++) {
		const share = Math.max(0, Math.min(1, (time - i * DISTRICT_SECONDS) / DISTRICT_SECONDS));
		slant(ctx, x + i * (cell + gap), y, cell, h, 'rgba(255,255,255,0.18)');
		if (share > 0) slant(ctx, x + i * (cell + gap), y, Math.max(h * 0.7, cell * share), h, time >= RUN_SECONDS - SPRINT_SECONDS ? SNACK : CYAN);
	}
}

/** Dual-slice kinetic dispatch banner: upper and lower ribbons sweep in from opposite sides and slice out cleanly. */
export function drawBanner(ctx, view, banner) {
	const { w, h, wide } = view;
	const age = banner.age / banner.life;
	const enter = 1 - (1 - Math.min(1, age * 6.5)) ** 3;
	const leave = Math.max(0, (age - 0.80) / 0.20) ** 2;
	const alpha = Math.min(1, age * 8) * Math.min(1, (1 - age) * 5.5);
	const shift = (1 - enter) * 180 - leave * 150;
	const baseSize = (wide ? 46 : 28) * (banner.share ?? 1);
	const size = fitSize(banner.text, baseSize, w * 0.82, { face: 'blade' });
	const textW = textWidth(banner.text, size, { face: 'blade' });
	const smallSize = banner.small ? fitSize(banner.small, Math.max(13, size * 0.34), w * 0.9) : 0;
	const smallW = banner.small ? textWidth(banner.small, smallSize) : 0;
	const bandW = Math.min(w * 0.96, Math.max(textW + size * 2.8, size * 9.5, smallW * (wide ? 1.3 : 1.08)));
	const bandH = banner.small ? size * 1.42 + smallSize + 36 : size * 1.78;

	ctx.save();
	ctx.globalAlpha = alpha;
	ctx.translate(w / 2, h * (wide ? 0.235 : 0.25));

	// Upper main slice sweeps in from right; lower accent rule sweeps in from left.
	ctx.save();
	ctx.translate(shift, 0);
	const topY = -size * 0.42;
	ctx.fillStyle = blend(ctx, -bandW / 2, bandW / 2, 0, [
		[0, 'rgba(10,3,32,0)'], [0.18, 'rgba(10,3,32,0.72)'], [0.82, 'rgba(10,3,32,0.72)'], [1, 'rgba(10,3,32,0)'],
	]);
	slant(ctx, -bandW / 2, topY, bandW, bandH, ctx.fillStyle);
	// Crisp top broken edge line and diagonal kinetic ticks.
	ctx.fillStyle = banner.color;
	fillSnapRect(ctx, -bandW * 0.36, topY, bandW * 0.56, 2.5);
	for (let i = 0; i < 3; i++) slant(ctx, -bandW * 0.44 + i * 11, topY + 6, 5, 12, banner.color);
	drawSign(ctx, banner.text, 0, 0, size, { color: banner.color, align: 'center', lean: 0.16 });
	if (banner.small) {
		drawText(ctx, banner.small, 0, size + 24, smallSize, { align: 'center', edge: INK });
	}
	ctx.restore();

	// Counter-sliding lower pink accent bar completes the sliced-strip motion.
	ctx.save();
	ctx.translate(-shift * 0.85, 0);
	ctx.fillStyle = PINK;
	fillSnapRect(ctx, -bandW * 0.28, topY + bandH - 3, bandW * 0.64, 2.5);
	if (!banner.small) for (let i = 0; i < 3; i++) slant(ctx, bandW * 0.38 + i * 10, topY + bandH - 14, 5, 10, CYAN);
	ctx.restore();

	ctx.restore();
}

const RANKS = [
	{ letter: 'SS', from: 210000, title: 'LEGEND!', color: '#7df9ff' },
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

/** Who gave Wonton the hardest time this shift: one playful line per hazard kind, or a clean-run boast. */
const CULPRIT_LINES = {
	truck: 'BULL TRUCK RAMMED YOUR ORDER!',
	cart: 'OCTOPUS CHEF SERVED YOU UP!',
	crab: 'HARBOR CRAB PINCHED YOUR SHIFT!',
	low: 'CONE GANG TRIPPED YOUR BOARD!',
	scooter: 'CYBER WASP STUNG YOUR STREAK!',
	steamer: 'STEAMER BUN FLATTENED YOUR RUN!',
	roller: 'SUSHI ROLL STEAMROLLED YOU!',
	high: 'NEON SNAKE BIT YOUR HELMET!',
	drone: 'CARGO DRONE CLIPPED YOUR EARS!',
	claw: 'ARCADE CLAW SNAGGED YOUR BAG!',
	beam: 'LASER FENCE SINGED YOUR FUR!',
	boom: 'GATE ARM CLOTHESLINED YOU!',
};

/** Picks the hazard hit most often (breaking ties by the latest bump), or boasts on a zero-crash shift. */
function culpritOf(run) {
	const bumps = run.bumps;
	if (!bumps.length) {
		const shaves = run.closeCalls;
		return {
			text: shaves >= 2 ? `UNTOUCHED! ${shaves} CLOSE SHAVES!` : 'NOT A SCRATCH! CLEAN SHIFT!',
			color: OWL,
		};
	}
	const counts = {};
	for (const kind of bumps) counts[kind] = (counts[kind] ?? 0) + 1;
	let worst = bumps[bumps.length - 1];
	let most = 0;
	for (const kind of bumps) {
		if (counts[kind] >= most) {
			most = counts[kind];
			worst = kind;
		}
	}
	const base = CULPRIT_LINES[worst] ?? 'THE STREET CAUGHT UP TO YOU!';
	return {
		text: most > 1 ? base.replace(/!$/, ` x${most}!`) : base,
		color: RED,
	};
}

export function drawGameOverScreen(ctx, view, run, result, age, time) {
	const { w, h, wide } = view;
	const dark = Math.min(0.76, age * 1.6);
	ctx.fillStyle = blend(ctx, 0, wide ? w * 0.68 : 0, wide ? 0 : h * 0.56, [[0, `rgba(8,3,26,${dark})`], [0.7, `rgba(8,3,26,${dark * 0.84})`], [1, 'rgba(8,3,26,0)']]);
	ctx.fillRect(0, 0, w, h);
	const enter = 1 - (1 - Math.min(1, age * 2.4)) ** 3;
	const counted = Math.floor(result.score * Math.min(1, age / SCORE_SETTLED) ** 0.6);
	const rank = rankOf(result.score);
	const story = culpritOf(run);
	const stats = [
		['OWLS FED', String(run.fed), OWL],
		['PERFECT THROWS', String(run.perfects), SNACK],
		['FLIGHTS / DIVES', run.lifts + '/' + run.dives, OWL],
	];

	if (wide) {
		const u = Math.min(1, w / 1280);
		ctx.save();
		ctx.translate(w * 0.05 - (1 - enter) * 500, h * 0.068);
		ctx.scale(u, u);
		receiptHeader(ctx, 0, -28, 690, rank, story, time, false);
		receiptCard(ctx, 0, 152, 690, 298, counted, result, stats, rank, age, time, false);
		nextRank(ctx, 0, 470, 690, 25, result, rank, age, run.fed);
		startButton(ctx, 0, 574, 690, 'PRESS ↑ TO RIDE AGAIN', time);
		ctx.restore();
	} else upright(ctx, view, (w, h) => {
		ctx.save();
		ctx.translate(w / 2, h * 0.052);
		ctx.scale(enter, enter);
		receiptHeader(ctx, -230, -24, 460, rank, story, time, true);
		receiptCard(ctx, -230, 102, 460, 246, counted, result, stats, rank, age, time, true);
		nextRank(ctx, -230, 366, 460, 19, result, rank, age, run.fed);
		ctx.restore();
		startButton(ctx, w / 2 - 220, h * 0.86, 440, 'TAP TO RIDE AGAIN', time);
	});
}

function receiptHeader(ctx, x, y, w, rank, story, time, centered) {
	if (centered) {
		drawText(ctx, 'GAME OVER', x + w / 2, y, 20, { align: 'center', color: CYAN, edge: INK });
		const titleSize = fitSize(rank.title, 46, w - 16, { face: 'blade' });
		drawSign(ctx, rank.title, x + w / 2, y + 28, titleSize, { color: PINK, align: 'center', lean: 0.12, time });
		storyStrip(ctx, x, y + 84, w, story, 18, true);
	} else {
		drawText(ctx, 'GAME OVER', x + 4, y, 26, { gap: 3, color: CYAN, edge: INK });
		drawMark(ctx, x + w - 20, y + 10, 34, CYAN);
		drawText(ctx, 'DELIVERY RECEIPT', x + w - 50, y + 4, 15, { align: 'right', color: QUIET, edge: INK });
		const titleSize = fitSize(rank.title, 70, w - 24, { face: 'blade' });
		drawSign(ctx, rank.title, x + 12, y + 44, titleSize, { color: PINK, lean: 0.12, time });
		storyStrip(ctx, x, y + 135, w, story, 25, false);
	}
}

/** High-contrast incident banner naming the hazard that ruined the run (or celebrating a spotless shift). */
function storyStrip(ctx, x, y, w, story, maxSize, centered) {
	const padX = centered ? 14 : 18;
	const size = fitSize(story.text, maxSize, w - padX * 2 - 12);
	const h = size + (centered ? 14 : 18);
	const top = y - h * 0.18;
	ctx.save();
	ctx.strokeStyle = story.color;
	ctx.lineWidth = snapWidth(ctx, 2.2);
	ctx.fillStyle = PLATE;
	cutPath(ctx, x, top, w, h, centered ? 9 : 11, ctx.lineWidth);
	ctx.fill();
	ctx.stroke();
	ctx.fillStyle = story.color;
	fillSnapRect(ctx, x, top + 4, centered ? 6 : 8, h - 8);
	drawText(ctx, story.text, centered ? x + w / 2 + 2 : x + padX + 4, top + (h - size) / 2, size, {
		color: story.color === OWL ? OWL : '#fff3f5',
		align: centered ? 'center' : 'left',
		edge: INK,
	});
	ctx.restore();
}

/** Delivery-receipt summary card: notched courier voucher, barcode spine, perforated tear line and official rank seal. */
function receiptCard(ctx, x, y, w, h, counted, result, stats, rank, age, time, compact) {
	const cut = compact ? 16 : 22;
	const notchY = compact ? y + 120 : y + 162;
	const nR = compact ? 7 : 9;
	ctx.save();
	// Offset dual-tone magenta border frames the courier voucher.
	ctx.strokeStyle = 'rgba(255,79,216,0.45)';
	ctx.lineWidth = snapWidth(ctx, 1.8);
	cutPath(ctx, x + 4, y + 4, w, h, cut, ctx.lineWidth);
	ctx.stroke();

	// Main dark receipt body with side tear notches at the perforation line.
	const cardStroke = snapWidth(ctx, 2.4);
	ctx.fillStyle = PLATE;
	poly(ctx, [
		[x + cut, y], [x + w, y], [x + w, notchY - nR], [x + w - nR, notchY], [x + w, notchY + nR],
		[x + w, y + h - cut], [x + w - cut, y + h], [x, y + h], [x, notchY + nR], [x + nR, notchY],
		[x, notchY - nR], [x, y + cut],
	], cardStroke);
	ctx.fill();
	ctx.strokeStyle = CYAN;
	ctx.lineWidth = cardStroke;
	ctx.stroke();

	// Heavy top-left docking corner accent and left-spine courier barcode.
	ctx.strokeStyle = PINK;
	ctx.lineWidth = snapWidth(ctx, 5);
	strokePolyline(ctx, [[x, y + cut * 2.1], [x, y + cut], [x + cut, y], [x + cut * 2.8, y]], ctx.lineWidth);

	const leftPad = compact ? 24 : 36;
	if (!compact) barcode(ctx, x + 12, y + 50, 10, 92, 'rgba(55,230,255,0.28)', true);

	const labelSize = compact ? 16 : 21;
	drawText(ctx, 'FINAL SCORE', x + leftPad, y + (compact ? 18 : 22), labelSize, { color: CYAN });
	if (result.isBest && (compact || age > 1.1)) {
		if (compact) drawText(ctx, 'NEW BEST!', x + w - 22, y + 18, 16, { color: SNACK, align: 'right' });
		else ribbon(ctx, x + 266, y + 14, 'NEW BEST!', time);
	} else {
		const bestTxt = result.best > 0 ? `BEST ${grouped(result.best)}` : 'MOVE TO SCORE';
		drawText(ctx, bestTxt, x + w - (compact ? 22 : 28), y + (compact ? 18 : 22), fitSize(bestTxt, labelSize, w * 0.45), { color: SNACK, align: 'right' });
	}

	const scoreStr = grouped(counted);
	const scoreMax = compact ? 52 : 80;
	const scoreSize = fitSize(scoreStr, scoreMax, w - leftPad - (compact ? 28 : 42), { face: 'blade' });
	drawText(ctx, scoreStr, x + leftPad + 4, y + (compact ? 54 : 68) + (scoreMax - scoreSize) * 0.35, scoreSize, { face: 'blade' });

	// Perforated dashed tear-line across the receipt separating total from itemized courier stats.
	ctx.fillStyle = 'rgba(55,230,255,0.34)';
	for (let dx = x + nR + 8; dx < x + w - nR - 12; dx += 14) fillSnapRect(ctx, dx, notchY - 1, 8, 2);

	const valRight = compact ? x + 314 : x + 468;
	stats.forEach(([name, value, color], i) => {
		const ry = notchY + (compact ? 14 + i * 34 : 16 + i * 38);
		const nSize = compact ? 15 : 22;
		const vSize = compact ? 22 : 28;
		const nameW = drawText(ctx, name, x + leftPad, ry + 3, fitSize(name, nSize, valRight - x - leftPad - 64), { color: '#d9cffc' });
		const valW = drawText(ctx, value, valRight, ry, fitSize(value, vSize, 96), { color, align: 'right' });
		// Dotted receipt leader connects each stat label to its right-aligned figure.
		const dStart = x + leftPad + nameW + 10;
		const dEnd = valRight - valW - 10;
		ctx.fillStyle = 'rgba(185,192,240,0.22)';
		for (let dx = dStart; dx < dEnd - 4; dx += 8) fillSnapRect(ctx, dx, ry + (compact ? 14 : 18), 3, 2);
	});

	rankStamp(ctx, compact ? x + 388 : x + 580, compact ? y + 184 : y + 230, compact ? 45 : 66, rank, age);
	ctx.restore();
}

/** Perforated tear-off progress stub showing exact progress toward the next courier rank. */
function nextRank(ctx, x, y, width, size, { score }, { above, from, color }, age, fed) {
	if (age < SCORE_SETTLED) return;
	const filled = 1 - (1 - Math.min(1, (age - SCORE_SETTLED) * 1.6)) ** 3;
	const training = fed === 0 || score < 15000;
	const target = Math.max(3, fed + 1);
	const goal = training ? { title: 'FEED ' + target + ' OWLS', color: OWL } : above ?? { from: score, title: 'YOUR OWN BEST!', color };
	const share = training ? fed / target : above ? Math.max(0, Math.min(1, (score - from) / (above.from - from))) : 1;
	const label = training ? 'GOAL:' : above ? 'NEXT:' : 'NOW BEAT';
	const goalTitle = goal.title.replace('!', '');
	const rightText = training ? fed + '/' + target : above ? `${grouped(goal.from - score)} TO GO` : '';
	const pad = size * 0.72;
	const boxY = y - size * 0.55;
	const boxH = size * 3.55;
	const cut = Math.min(16, boxH * 0.22);

	ctx.save();
	ctx.strokeStyle = goal.color;
	ctx.lineWidth = snapWidth(ctx, 2.2);
	ctx.fillStyle = PLATE;
	cutPath(ctx, x, boxY, width, boxH, cut, ctx.lineWidth);
	ctx.fill();
	ctx.stroke();
	// Left accent strip marks the tear-off progress stub.
	ctx.fillStyle = goal.color;
	fillSnapRect(ctx, x, boxY + cut, 5, boxH - cut - 4);

	const leftW = textWidth(label, 1) + 0.85 + textWidth(goalTitle, 1);
	const rightW = rightText ? textWidth(rightText, 1) : 0;
	const minGap = rightText ? 1.8 : 0;
	const textSize = Math.min(size, (width - pad * 2) / (leftW + rightW + minGap));
	const textY = y + (size - textSize) * 0.5;
	const labelW = drawText(ctx, label, x + pad, textY, textSize, { color: '#ffffff' });
	drawText(ctx, goalTitle, x + pad + labelW + textSize * 0.85, textY, textSize, { color: goal.color });
	if (rightText) drawText(ctx, rightText, x + width - pad, textY, textSize, { color: '#ffffff', align: 'right' });

	// Stepped segmented gauge cells inside the progress bar.
	const barX = x + pad;
	const barW = width - pad * 2;
	const barY = y + size * 1.55;
	const barH = size * 1.02;
	const segs = training ? target : 18;
	const gap = 4;
	const segW = (barW - gap * (segs - 1)) / segs;
	const litCount = share * filled * segs;
	for (let i = 0; i < segs; i++) {
		const sx = barX + i * (segW + gap);
		const part = Math.max(0, Math.min(1, litCount - i));
		slant(ctx, sx, barY, segW, barH, 'rgba(255,255,255,0.16)');
		if (part > 0.02) slant(ctx, sx, barY, segW * part, barH, part < 0.99 && share < 0.99 ? '#ffffff' : goal.color);
	}
	ctx.restore();
}

export function drawSoundHint(ctx, view, muted, toast) {
	const { w, h, wide } = view;
	if (toast) drawText(ctx, toast.text, w / 2, h * 0.88, wide ? 24 : 17, { color: CYAN, align: 'center', glow: 0.2 });
	else if (wide) {
		const text = muted ? 'M: UNMUTE' : 'M: MUTE';
		drawText(ctx, text, w - 28, h - 40, 14, { align: 'right', color: QUIET, edge: 'rgba(10,4,32,0.85)' });
	}
}

/** Embossed corporate inspection seal with an inner broken reticle ring and stamped rank letter. */
function rankStamp(ctx, x, y, r, rank, age) {
	const land = Math.min(1, Math.max(0, (age - 1.1) * 5));
	if (land <= 0) return;
	ctx.save();
	ctx.translate(x, y);
	ctx.rotate(-0.14);
	const size = 1 + (1 - land) * 1.35;
	ctx.scale(size, size);
	ctx.globalAlpha = land;

	// Outer serrated inspection seal.
	ctx.fillStyle = '#18083a';
	ctx.strokeStyle = rank.color;
	ctx.lineWidth = r * 0.09;
	ctx.beginPath();
	for (let i = 0; i < 32; i++) {
		const turn = (i / 32) * TAU;
		const edge = i % 2 ? r * 1.03 : r * 0.93;
		ctx.lineTo(Math.cos(turn) * edge, Math.sin(turn) * edge);
	}
	ctx.closePath();
	ctx.fill();
	ctx.stroke();

	// Inner broken double-arc reticle ring.
	ctx.strokeStyle = 'rgba(255,255,255,0.45)';
	ctx.lineWidth = Math.max(1.5, r * 0.035);
	for (const start of [0.25, Math.PI + 0.25]) {
		ctx.beginPath();
		ctx.arc(0, 0, r * 0.78, start, start + Math.PI - 0.5);
		ctx.stroke();
	}

	drawText(ctx, 'RANK', 0, -r * 0.69, r * 0.19, { align: 'center', color: QUIET });
	const letterSize = fitSize(rank.letter, r * 0.86, r * 1.02, { face: 'blade' });
	drawText(ctx, rank.letter, 0, -letterSize * 0.36, letterSize, { face: 'blade', color: rank.color, align: 'center' });
	ctx.restore();
}

function ribbon(ctx, x, y, text, time) {
	const width = textWidth(text, 20) + 38;
	ctx.save();
	ctx.translate(x + width / 2, y + 18);
	ctx.rotate(Math.sin(time * 4) * 0.018);
	slant(ctx, -width / 2, -18, width, 36, SNACK);
	drawText(ctx, text, 0, -10, 20, { color: '#3b1400', align: 'center' });
	ctx.restore();
}

/** Cyber-corporate primary trigger button with offset cyan ghost frame and notched end grips. */
function startButton(ctx, x, y, width, text, time) {
	const pulse = 0.5 + 0.5 * Math.sin(time * 4.0);
	const h = 74;
	const cut = 18;
	ctx.save();
	// Soft outer pink aura.
	ctx.fillStyle = `rgba(255,79,216,${0.14 + pulse * 0.12})`;
	cutPath(ctx, x - 8, y - 8, width + 16, h + 16, cut + 5);
	ctx.fill();

	// Offset electric-cyan ghost silhouette gives sharp dual-tone terminal contrast.
	ctx.strokeStyle = CYAN;
	ctx.lineWidth = snapWidth(ctx, 2.5);
	cutPath(ctx, x + 5, y + 5, width, h, cut, ctx.lineWidth);
	ctx.stroke();

	// Primary hot-pink body with crisp white edge and notched grip ticks.
	ctx.fillStyle = '#ff2fb4';
	ctx.strokeStyle = '#ffffff';
	ctx.lineWidth = snapWidth(ctx, 3.5);
	cutPath(ctx, x, y, width, h, cut, ctx.lineWidth);
	ctx.fill();
	ctx.stroke();

	// Diagonal grip slashes on both ends.
	for (const at of [x + 18, x + width - 36]) {
		slant(ctx, at, y + 23, 7, 28, '#ffffff');
		slant(ctx, at + 11, y + 23, 4, 28, 'rgba(255,255,255,0.55)');
	}

	const size = fitSize(text, 28, width - 108);
	drawText(ctx, text, x + width / 2, y + (h - size) / 2, size, { align: 'center', edge: 'rgba(42,10,60,0.45)' });
	ctx.restore();
}

/** Give the second press its own line above the basic controls. */
function keyLegend(ctx, x, y) {
	drawText(ctx, 'AT EDGE: PRESS AGAIN TO FEED', x, y, 26, { face: 'blade', color: OWL, lean: 0.06, edge: INK });
	drawText(ctx, '←→ MOVE  ↑ JUMP  ↓ SLIDE  ↑↑ FLY', x, y + 42, 21, { color: '#ffffff', edge: INK });
}

/** Scales down a font size automatically so varying glyph widths never clip their container. */
function fitSize(text, maxSize, maxWidth, options) {
	const unit = textWidth(text, 1, options) || 1;
	return Math.min(maxSize, Math.max(8, maxWidth / unit));
}

/** Returns the active transform when axis-aligned, or null when rotated/skewed. */
function axisMatrix(ctx) {
	const m = ctx.getTransform();
	return Math.abs(m.b) < 1e-4 && Math.abs(m.c) < 1e-4 && m.a > 0 && m.d > 0 ? m : null;
}

/** Rounds a stroke thickness to whole physical device pixels so hairlines stay crisp at 1280, 2560 and 3840. */
function snapWidth(ctx, width) {
	const m = axisMatrix(ctx);
	if (!m) return width;
	return Math.max(1, Math.round(width * m.a)) / m.a;
}

function snapCoord(m, x, y, strokeW) {
	const pxW = strokeW > 0 ? Math.max(1, Math.round(strokeW * m.a)) : 0;
	const half = pxW & 1 ? 0.5 : 0;
	return [
		(Math.round(x * m.a + m.e - half) + half - m.e) / m.a,
		(Math.round(y * m.d + m.f - half) + half - m.f) / m.d,
	];
}

function fillSnapRect(ctx, x, y, w, h) {
	const m = axisMatrix(ctx);
	if (!m) {
		ctx.fillRect(x, y, w, h);
		return;
	}
	const x0 = Math.round(x * m.a + m.e);
	const y0 = Math.round(y * m.d + m.f);
	const x1 = Math.max(x0 + 1, Math.round((x + w) * m.a + m.e));
	const y1 = Math.max(y0 + 1, Math.round((y + h) * m.d + m.f));
	ctx.fillRect((x0 - m.e) / m.a, (y0 - m.f) / m.d, (x1 - x0) / m.a, (y1 - y0) / m.d);
}

function strokePolyline(ctx, pts, strokeW = ctx.lineWidth) {
	const m = axisMatrix(ctx);
	ctx.beginPath();
	for (let i = 0; i < pts.length; i++) {
		const [px, py] = m ? snapCoord(m, pts[i][0], pts[i][1], strokeW) : pts[i];
		if (i === 0) ctx.moveTo(px, py);
		else ctx.lineTo(px, py);
	}
	ctx.stroke();
}

function terminalCorner(ctx, x, y, len, sx, sy, color) {
	ctx.save();
	ctx.strokeStyle = color;
	ctx.globalAlpha = 0.55;
	ctx.lineWidth = snapWidth(ctx, 2);
	strokePolyline(ctx, [[x + sx * len, y], [x, y], [x, y + sy * len]], ctx.lineWidth);
	ctx.restore();
}

function barcode(ctx, x, y, w, h, color, vertical = false) {
	const bars = [2, 1, 3, 1, 2, 1, 1, 2, 3, 1];
	const total = bars.reduce((a, b) => a + b + 1, 0);
	ctx.fillStyle = color;
	let pos = 0;
	for (const weight of bars) {
		if (vertical) fillSnapRect(ctx, x, y + (pos / total) * h, w, (weight / total) * h);
		else fillSnapRect(ctx, x + (pos / total) * w, y, (weight / total) * w, h);
		pos += weight + 1;
	}
}

function poly(ctx, pts, strokeW = 0) {
	const m = strokeW > 0 ? axisMatrix(ctx) : null;
	ctx.beginPath();
	for (let i = 0; i < pts.length; i++) {
		const [px, py] = m ? snapCoord(m, pts[i][0], pts[i][1], strokeW) : pts[i];
		if (i === 0) ctx.moveTo(px, py);
		else ctx.lineTo(px, py);
	}
	ctx.closePath();
}

function blend(ctx, x0, x1, y1, stops) {
	const paint = ctx.createLinearGradient(x0, 0, x1, y1);
	for (const stop of stops) paint.addColorStop(...stop);
	return paint;
}

function cutPath(ctx, x, y, w, h, cut, strokeW = 0) {
	poly(ctx, [[x + cut, y], [x + w, y], [x + w, y + h - cut], [x + w - cut, y + h], [x, y + h], [x, y + cut]], strokeW);
}

function slant(ctx, x, y, w, h, color) {
	const lean = h * 0.13;
	ctx.fillStyle = color;
	poly(ctx, [[x + lean, y], [x + w + lean, y], [x + w - lean, y + h], [x - lean, y + h]]);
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
