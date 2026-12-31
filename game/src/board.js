// The board's own light: jets, ribbons and sparks. The hotter the combo, the wilder.
import { MAX_COMBO, hash } from './dodgeThrowSmash.js';
import { BOARD, DOOR, RUSH, SNACK } from './palette.js';
import { plus, turned } from './gl.js';
import { PUFF, SPARK, STREAK, add, burst } from './sparks.js';

const WHITE = [1, 0.95, 0.9];
const JETS = [[-0.13, -0.6, 0.02], [0.13, -0.6, 0.02]];
const PODS = [[0, 0.5, -0.06], [0, -0.5, -0.06]];

/** Blue at first, gold from a combo of four, every colour in turn at a full one. */
export function boardColor(run, time) {
	if (run?.turbo > 0) return RUSH;
	if (run?.combo >= MAX_COMBO) return [0, 2.1, 4.2].map((shift) => 0.08 + 0.92 * Math.max(0, Math.sin(time * 5 + shift)) ** 1.5);
	return run && (run.combo >= 4 || run.level.sprint) ? SNACK : BOARD;
}

export function shock(sparks, x, color, power) {
	for (let i = 0; i < 48; i++) {
		const turn = (i / 48) * Math.PI * 2;
		add(sparks, { x, y: 0, z: 0.06, vx: Math.cos(turn) * power, vy: Math.sin(turn) * power, color, size: 0.034, streak: 0.06, drag: 5, life: 0.42, power: 5 });
	}
}

/** boost: 1 just after a launch, fading. */
export function lightBoard(sparks, sprites, { at, turn }, { run, riding, pace, lean, boost, time, dt, calm }) {
	const on = (point) => plus(at, turned(turn, point));
	const color = boardColor(riding ? run : null, time);
	const wild = riding && run.combo >= MAX_COMBO;

	const long = 0.3 + pace * 0.65 + boost * 1.3;
	JETS.forEach((jet, i) => {
		const flicker = calm ? 1 : 0.8 + 0.2 * Math.sin(time * 71 + i * 2) + 0.12 * Math.sin(time * 113 + i);
		const flame = turned(turn, [0, -long * flicker, -0.1]);
		sprites.loose([...on(jet), 0.1 + boost * 0.07], [...flame, STREAK], color, 2.6 * flicker);
		sprites.loose([...on(jet), 0.04 + boost * 0.03], [...flame.map((v) => v * 0.6), STREAK], WHITE, 3 * flicker);
		sprites.loose([...on(jet), 0.2], [0, 0, 0, SPARK], color, 1.6);
	});
	for (const pod of PODS) {
		const [x, y, z] = on(pod);
		sprites.loose([x, y, z, 0.12], [0, 0, -Math.min(z, 0.5), STREAK], color, 1.1);
		sprites.loose([x, y, 0.06, 0.34], [0, 0, 0, PUFF], color, 0.5 / (1 + z * 2));
	}

	const { trail } = sparks;
	for (let i = 1; i < trail.length; i++) {
		const [a, b] = [trail[i - 1], trail[i]];
		const share = i / trail.length;
		// What he left up in the air fades as he dives, or the camera would fall through it.
		const below = Math.max(0, 1 - Math.max(0, a.z - at[2] - 0.35) * 1.4);
		if (!below) continue;
		for (const side of a.wild ? [-0.2, 0, 0.2] : [-0.16, 0.16]) sprites.loose([a.x + side, a.y, a.z, 0.035 + 0.05 * share], [b.x - a.x, b.y - a.y, b.z - a.z, STREAK], a.color, 1.5 * share * share * below);
	}
	if (!riding) return;
	const [x, y, z] = on([0, -0.8, 0.12]);
	const last = trail[trail.length - 1];
	if (!last || y - last.y > 0.3) trail.push({ x, y, z, color, wild });

	const down = run.slide > 0;
	if (run.y < 0.1 && (down || Math.abs(lean) > 0.3)) {
		for (let n = Math.random() + dt * (down ? 150 : 110); n >= 1; n--) {
			const side = down ? Math.sign(Math.random() - 0.5) : Math.sign(lean);
			const [ex, ey] = on([side * 0.24, -0.75 + Math.random() * 0.6, 0]);
			add(sparks, {
				x: ex, y: ey, z: 0.05, vx: (down ? side : -side) * (0.6 + Math.random() * 2.6), vy: -2 - Math.random() * 5, vz: 0.8 + Math.random() * 2.6,
				color: Math.random() < 0.4 ? WHITE : color, size: 0.016 + Math.random() * 0.022, streak: 0.05, gravity: 11, life: 0.25 + Math.random() * 0.35, power: 7,
			});
		}
	}
	if (!wild || calm) return;

	const now = Math.floor(time * 22);
	for (let bolt = 0; bolt < 4; bolt++) {
		if (hash(now, bolt) < 0.35) continue;
		const side = bolt % 2 ? 1 : -1;
		let from = on([side * 0.22, hash(now, bolt + 9) * 1.4 - 0.7, 0.06]);
		for (let i = 1; i < 5; i++) {
			const to = [from[0] + side * (0.02 + hash(now, bolt * 7 + i) * 0.16), from[1] + hash(now + i, bolt) * 0.4 - 0.2, Math.max(0.04, from[2] - 0.13 + hash(i, now + bolt) * 0.12)];
			const reach = [...plus(to, from, -1), STREAK];
			sprites.loose([...from, 0.018], reach, WHITE, 5);
			sprites.loose([...from, 0.06], reach, color, 2);
			from = to;
		}
	}
}

/** Sweeps a low, ground-hugging light arc off the board tail so reactions read as board thrust without ringing the pup. */
function kickArc(sparks, x, dir, color, strong = false) {
	const count = strong ? 8 : 6;
	const reach = strong ? 0.92 : 0.68;
	for (let i = 0; i < count; i++) {
		const u = i / (count - 1);
		const ang = (0.35 + u * 1.15) * dir;
		const rad = 0.4 + u * reach;
		const px = x + Math.sin(ang) * rad;
		const py = -0.25 - Math.cos(ang) * rad * 0.62;
		const pz = 0.08 + Math.sin(u * Math.PI) * (strong ? 0.24 : 0.16);
		const speed = (strong ? 4.4 : 3.2) * (0.75 + u * 0.4);
		add(sparks, {
			x: px, y: py, z: pz,
			vx: Math.cos(ang) * dir * speed * 0.85, vy: Math.sin(ang) * dir * speed * 0.45 - 1.6, vz: 0.35 * (1 - u),
			color, kind: STREAK, size: (strong ? 0.062 : 0.048) * (1 - u * 0.62), streak: 0.065, drag: 4.2, life: strong ? 0.28 : 0.23, power: (strong ? 4.2 : 2.8) * (1 - u * 0.42),
		});
	}
}

/** What the board makes of the things that happen. Returns how much it is boosted. */
export function boardReacts(sparks, event, run, time) {
	const color = boardColor(run, time);
	if (event.type === 'jump') {
		shock(sparks, run.x, event.ramp ? BOARD : color, event.ramp ? 11 : 6);
		if (event.ramp) for (const dir of [-1, 1]) kickArc(sparks, run.x, dir, BOARD, true);
		return event.ramp ? 1 : 0.45;
	}
	if (event.type === 'land') shock(sparks, run.x, color, 7);
	if (event.type === 'sprint') shock(sparks, run.x, SNACK, 14);
	if (event.type === 'deliver') {
		// Whip low mint arcs away from the throw side; full combo and perfect throws kick harder.
		const away = -(event.side ?? 1);
		if (event.full) {
			shock(sparks, run.x, SNACK, 11);
			for (const dir of [-1, 1]) kickArc(sparks, run.x, dir, SNACK, true);
			return 0.95;
		}
		kickArc(sparks, run.x, away, DOOR, !!event.perfect);
		if (event.perfect) kickArc(sparks, run.x, away, WHITE, false);
		return event.perfect ? 0.8 : 0.6;
	}
	if (event.type === 'close') {
		const side = event.side ?? 1;
		burst(sparks, [run.x + side * 0.55, 0.3, run.y + 0.7], 10, WHITE, 4.2, { ahead: 5 });
		kickArc(sparks, run.x, -side, color, false);
		return 0.55;
	}
	if (event.type === 'catch' && event.rush) {
		for (const dir of [-1, 1]) kickArc(sparks, run.x, dir, RUSH, false);
		return 0.45;
	}
	return { sprint: 1, swerve: 0.3 }[event.type] ?? 0;
}
