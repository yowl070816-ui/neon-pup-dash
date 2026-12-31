// Draws the 3D street: shadows, road light, mirror world, scene, lens.
import { drawInstances, drawInto, dropTarget, loadArrays, loadPicture, lookAt, makeMesh, makeProgram, makeTarget, orthographic, plus, times, turnAbout, turned, turnTimes, unit, use } from './gl.js';
import { createPupMoves } from './pupMoves.js';
import { SHOP_KINDS } from './dodgeThrowSmash.js';
import { Instances, STANDING, createStreet } from './street.js';
import { RUSH, SLOT_COLORS, lookOf, mix, scaled } from './palette.js';
import * as glsl from './shaders.js';

const KEY_FROM = unit([-0.42, -0.62, 0.86]);
const BOX_SIZE = 0.46;
/** So many pixels the street is drawn with, whatever the window: more than a small one shows, for cleaner edges, and fewer than a huge one. */
const PIXELS = 3.7e6;
const PHONE_PIXELS = 1.6e6;
/** Seconds a snack takes from the road over his head into the bag. */
const FLIGHT = 0.3;

export async function createStage(canvas, onProgress = () => {}) {
	const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, powerPreference: 'high-performance' });
	if (!gl) throw new Error('This browser has no WebGL2.');
	if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) throw new Error('This device cannot draw in high range.');
	gl.getExtension('OES_texture_float_linear');
	const small = Math.min(window.innerWidth, window.innerHeight) < 600;

	const programs = {};
	for (const [name, vertex, fragment] of [
		['thing', 'THING', 'THING'], ['thingShadow', 'THING', 'DARK'], ['pup', 'PUP', 'PUP'], ['pupShadow', 'PUP', 'DARK'], ['pool', 'POOL', 'POOL'], ['road', 'ROAD', 'ROAD'],
		['holo', 'THING', 'HOLO'], ['sky', 'FULL', 'SKY'], ['tower', 'TOWER', 'TOWER'], ['sprite', 'SPRITE', 'SPRITE'], ['shrink', 'FULL', 'SHRINK'], ['grow', 'FULL', 'GROW'], ['lens', 'FULL', 'LENS'], ['smooth', 'FULL', 'SMOOTH'], ['show', 'FULL', 'SHOW'],
	]) programs[name] = makeProgram(gl, name, glsl.UNIFORMS, glsl[vertex + '_VERTEX'], glsl[fragment + '_FRAGMENT']);

	let loaded = 0;
	const jobs = [];
	const fetchOne = (promise) => {
		jobs.push(promise.then((value) => {
			loaded += 1;
			onProgress(loaded / jobs.length);
			return value;
		}));
		return jobs[jobs.length - 1];
	};
	const picture = (name, options) => fetchOne(loadPicture(gl, `art/${name}.webp`, { largest: small ? 1024 : 2048, ...options }));
	const arrays = (name) => fetchOne(loadArrays(`art/${name}.bin`));
	const flat = { srgb: false };
	const [pup, moves, props, propsColor, propsLight, stalls, stallsColor, stallsLight, skin, surface, relief, roadColor, roadRelief, ...shopParts] = await Promise.all([
		arrays('pup'), arrays('moves'), arrays('props'), picture('props', small ? {} : { largest: 4096 }), picture('props-light', flat), arrays('stalls'), picture('stalls'), picture('stalls-light', flat),
		picture('pup-skin'), picture('pup-surface', flat), picture('pup-relief', flat),
		picture('road', { repeat: true }), picture('road-relief', { srgb: false, repeat: true }),
		...Array.from({ length: SHOP_KINDS }, (_, i) => [arrays(`shop${i}`), picture(`shop${i}`), picture(`shop${i}-light`, flat), picture(`shop${i}-pool`, flat)]).flat(),
	]);
	const shops = Array.from({ length: SHOP_KINDS }, (_, i) => {
		const [mesh, color, light, pool] = shopParts.slice(i * 4, i * 4 + 4);
		const parts = bigFirst(mesh.arrays);
		return { mesh: makeMesh(gl, mesh.arrays, true), parts, color, light, pool };
	});
	const sheets = [
		{ things: props.info.things, mesh: makeMesh(gl, props.arrays, true), look: { uColor: propsColor, uBaked: propsLight } },
		{ things: stalls.info.things, mesh: makeMesh(gl, stalls.arrays, true), look: { uColor: stallsColor, uBaked: stallsLight } },
	];
	const pupMesh = makeMesh(gl, pup.arrays);
	const bare = pup.info.bare;
	const road = makeMesh(gl, roadShape());
	const loose = makeMesh(gl, { position: new Float32Array(3) }, true); // sprites, pools and towers make their own corners
	const nothing = gl.createVertexArray();

	const move = createPupMoves(pup.info, moves);
	const street = createStreet();
	const sprites = new Instances(256);
	const shadow = makeTarget(gl, small ? 1024 : 2048, small ? 2048 : 4096, { format: 'depth' });
	const streetLight = makeTarget(gl, 128, 1024, { mips: true });
	const snacks = Array.from({ length: 5 }, () => ({ from: null, age: 0, off: [0, 0, 0], speed: [0, 0, 0], was: null }));
	let size = null;

	function fit(width, height, quality) {
		const key = `${width}x${height}@${quality}`;
		if (size?.key === key) return;
		if (size) for (const target of [size.scene, size.clean, size.mirror, size.lens, size.smooth, ...size.halves]) dropTarget(gl, target);
		let larger = Math.min(small ? 1 : 1.5, Math.sqrt((small ? PHONE_PIXELS : PIXELS) / (width * height)));
		if (Math.abs(larger - 1) < 0.03) larger = 1; // almost the same would only blur it
		const [w, h] = [width, height].map((side) => Math.max(2, Math.round(side * quality * larger)));
		const [mirrorW, mirrorH] = [width, height].map((side) => Math.max(1, Math.round((side * quality * Math.min(1, larger)) / 2)));
		const samples = Math.min(quality < 0.7 ? 2 : 4, gl.getParameter(gl.MAX_SAMPLES));
		size = { key, w, h, scene: makeTarget(gl, w, h, { samples, depth: true }), clean: makeTarget(gl, w, h), mirror: makeTarget(gl, mirrorW, mirrorH, { mips: true, depth: true }), lens: makeTarget(gl, w, h, { format: 'screen' }), smooth: makeTarget(gl, w, h, { format: 'screen' }), halves: [] };
		for (let i = 1; i <= 6; i++) size.halves.push(makeTarget(gl, Math.max(2, w >> i), Math.max(2, h >> i)));
	}

	function full(program, values) {
		use(gl, program, values);
		gl.bindVertexArray(nothing);
		gl.drawArrays(gl.TRIANGLES, 0, 3);
	}

	function drawProps(kinds, program) {
		for (const { things, mesh, look } of sheets) {
			use(gl, program, look);
			for (const kind of kinds) {
				if (!things[kind]) continue;
				const { data, count } = street.things[kind];
				let end = count;
				// Only trim the tail: thrown parts can arrive out of order.
				if (program === programs.thingShadow) {
					while (end && data[(end - 1) * 20 + 7] > 56) end--;
				}
				if (!end) continue;
				// Keep playable silhouettes distinct against the pink dawn haze.
				use(gl, program, { uReach: REACH[kind] ?? 1.75, uFogDepth: STANDING.includes(kind) ? 0.009 : 0.018 });
				drawInstances(gl, mesh, data, end, things[kind].first, things[kind].count);
			}
		}
	}

	function drawShops({ mesh, parts }, { data, count }, mirrored, quality) {
		const [close, end] = mirrored ? [0, quality < 0.7 ? 50 : 90] : [quality < 0.7 ? 18 : 40, 999];
		let near = 0;
		let all = 0;
		for (let i = 0; i < count; i++) {
			const y = data[i * 20 + 7];
			if (y < close) near = i + 1;
			if (y < end) all = i + 1;
		}
		drawInstances(gl, mesh, data, near);
		drawInstances(gl, mesh, data.subarray(near * 20), all - near, 0, mirrored ? parts.rough : parts.far);
	}

	function drawPup(values, program, shells) {
		use(gl, program, values, { uBones: move.matrices, uFurry: 0, uShells: 1, uSkin: skin, uSurface: surface, uRelief: relief, uStrands: 760 });
		gl.bindVertexArray(pupMesh.vao);
		gl.drawElements(gl.TRIANGLES, pupMesh.count, gl.UNSIGNED_INT, 0);
		if (!shells) return;
		gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
		use(gl, program, { uFurry: 1, uShells: shells });
		gl.drawElementsInstanced(gl.TRIANGLES, pupMesh.count - bare, gl.UNSIGNED_INT, bare * 4, shells);
		gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
	}

	function drawWorld(scene, common, mirrored) {
		const { playing } = scene;
		gl.enable(gl.DEPTH_TEST);
		gl.enable(gl.CULL_FACE);
		gl.frontFace(mirrored ? gl.CW : gl.CCW);
		const values = { ...common, uMirror: mirrored ? -1 : 1 };
		// Seen from behind on a bright street, a cold white edge cuts him out of it.
		const rim = playing ? plus(common.uRimColor, [2.6, 2.8, 3.2]) : common.uRimColor;
		drawPup({ ...values, uRim: rim, uFlash: scene.pupFlash, uWind: scene.wind }, programs.pup, mirrored ? 0 : scene.shells);
		use(gl, programs.thing, values, { uIsShop: 0, uSlots: SLOTS, uGlow: 1 });
		drawProps([...STANDING, 'lanterns', 'airship', ...GATES], programs.thing);
		use(gl, programs.thing, { uIsShop: 1, uFogDepth: common.uFogDepth });
		shops.forEach((shop, i) => {
			use(gl, programs.thing, { uColor: shop.color, uBaked: shop.light });
			drawShops(shop, street.shops[i], mirrored, scene.quality);
		});
		use(gl, programs.tower, values);
		drawInstances(gl, loose, street.towers.data, street.towers.count, 0, 30);
		if (!mirrored) {
			use(gl, programs.road, values, { uRoadColor: roadColor, uRoadRelief: roadRelief, uReflection: size.mirror.texture });
			gl.bindVertexArray(road.vao);
			gl.drawElements(gl.TRIANGLES, road.count, gl.UNSIGNED_INT, 0);
		}
		gl.disable(gl.CULL_FACE);
		gl.depthFunc(gl.LEQUAL);
		full(programs.sky, values);
		gl.depthFunc(gl.LESS);
		gl.enable(gl.BLEND);
		gl.blendFunc(gl.ONE, gl.ONE);
		gl.depthMask(false);
		gl.enable(gl.CULL_FACE);
		use(gl, programs.holo, values);
		for (const [name, { data, count }] of Object.entries(street.holos)) drawInstances(gl, sheets[0].mesh, data, count, props.info.things[name].first, props.info.things[name].count);
		gl.disable(gl.CULL_FACE);
		use(gl, programs.sprite, values);
		drawQuads(sprites);
		gl.depthMask(true);
		gl.disable(gl.BLEND);
	}

	function drawQuads({ data, count }) {
		if (!count) return;
		gl.bindVertexArray(loose.vao);
		gl.bindBuffer(gl.ARRAY_BUFFER, loose.instances);
		gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, count * 20), gl.DYNAMIC_DRAW);
		gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
	}

	/** The snacks he carries: over his head into the bag, where they rattle and hop. */
	function pack(dt, count, playing) {
		const { slot, turn, back, snack } = move.bag;
		const out = [];
		for (let i = 0; i < snacks.length; i++) {
			const box = snacks[i];
			if (i >= count) {
				box.from = box.was = null;
				continue;
			}
			const target = slot(i);
			if (!box.from) Object.assign(box, { from: plus(move.board.at, [0, 1, 1.15]), age: playing ? 0 : FLIGHT, off: [0, 0, 0], speed: [0, 0, 0] });
			box.age += dt;
			const way = Math.min(1, box.age / FLIGHT);
			// It stays behind when the bag moves, the higher it lies the more.
			const loose = 0.012 + 0.012 * i;
			for (let a = 0; a < 3; a++) {
				if (box.was && way === 1) box.off[a] -= (target[a] - box.was[a]) * (a > 1 ? 0.5 : 0.3);
				for (let n = 0, steps = Math.max(1, Math.ceil(dt / 0.008)); n < steps; n++) {
					box.speed[a] -= (box.off[a] * 520 + box.speed[a] * 20) * (dt / steps);
					box.off[a] += box.speed[a] * (dt / steps);
				}
				box.off[a] = Math.max(a > 1 ? -0.004 : -loose, Math.min(a > 1 ? loose * 1.6 : loose, box.off[a]));
			}
			box.was = target;
			let at = plus(target, box.off);
			if (i > 1) at = plus(at, back, Math.max(0, move.inHead(plus(at, turned(turn, [0, 0, 0.1])), 0.12)));
			let lean = turnTimes(turn, turnAbout([0, 0, 1], [0.06, -0.09, -0.12, 0.08, 0.5][i]));
			if (way < 1) {
				const over = plus(box.from, plus(at, box.from, -1), way);
				at = [over[0], over[1], over[2] + 4.6 * way * (1 - way)];
				lean = turnTimes(lean, turnAbout([1, 0, 0], (1 - way) * 5));
			} else if (box.age - dt < FLIGHT) box.speed[2] = 0.9;
			out.push({ at, turn: lean, size: BOX_SIZE + (snack - BOX_SIZE) * way });
		}
		return out;
	}

	return {
		move, street, sprites, gl,

		draw(scene) {
			const { view, bend, run, time, dt, distance, index, fade, sprint, width, height, quality } = scene;
			fit(width, height, quality);
			const look = lookOf(index, fade);
			street.lay({ look, distance, time, gates: scene.gates });
			if (scene.playing) {
				street.layRun(run, time, scene.hits, scene.hand, sprint);
				if (scene.crew) street.layCrew({ ...scene.crew, time, dt, run, bag: move.bag, crown: move.crown, sprites });
				if (scene.finishAt) street.layWelcome(scene.finishAt - distance, run.fed, time);
			}
			if (scene.chaser) street.layChaser(time, ...scene.chaser);
			if (scene.guests) street.layGuests(time, ...scene.guests);
			street.layBoxes([...pack(dt, scene.boxes, scene.playing), ...scene.looseBoxes]);
			const { at: boardAt } = move.board;
			if (scene.turbo > 0.02) street.glowOnRoad(boardAt[0], 1.5, 4, 7, RUSH, scene.turbo * 2.4);
			street.glowOnRoad(boardAt[0], boardAt[1], 1.5 + boardAt[2] * 0.4, 1.9 + boardAt[2] * 0.4, scene.boardColor, 1.5 / (1 + Math.max(0, boardAt[2]) * 1.4));

			const shadowView = times(orthographic(6.5, 14, 0, 60), lookAt([KEY_FROM[0] * 30, 8 + KEY_FROM[1] * 30, KEY_FROM[2] * 30], [0, 8, 0], 0, [0, 1, 0]));
			const common = {
				uView: view.matrix, uUnview: view.back, uEye: view.eye, uBend: bend, uTime: time, uDistance: distance % 108000,
				uHaze: scaled(look.haze, 1), uAmbient: scaled(look.ambient, 0.42), uSky: scaled(look.middle, 0.8), uKey: scaled(look.key, scene.keyLight), uKeyFrom: KEY_FROM,
				uTop: scaled(look.top, 0.8), uMiddle: scaled(look.middle, 0.75), uLow: scaled(look.low, 0.7),
				uFogDepth: 0.018, uStreet: streetLight.texture, uShadow: shadow.texture, uShadowView: shadowView,
				uSignA: look.signs[0], uSignB: look.trims[0], uRimColor: plus(scaled(look.edges[0], 1.4), RUSH, scene.turbo * 4),
				uEdgeA: mix(look.edges[0], [1, 0.55, 0.08], sprint), uEdgeB: mix(look.edges[1], [1, 0.55, 0.08], sprint), uLine: mix([0.75, 0.8, 1], [1, 0.7, 0.2], sprint),
				uSprint: sprint, uCalm: scene.playing ? 1 : 0.3, uDusk: scene.dusk, uPupX: scene.pup.x, uAloft: scene.pup.aloft ? 1 : 0, uMoon: unit(scene.moon), uMoonSize: scene.moonSize,
			};

			gl.disable(gl.BLEND);
			gl.enable(gl.DEPTH_TEST);
			gl.disable(gl.CULL_FACE);
			drawInto(gl, shadow);
			gl.clear(gl.DEPTH_BUFFER_BIT);
			const dark = { uView: shadowView, uBend: [0, 0], uMirror: 1, uEye: view.eye };
			drawPup(dark, programs.pupShadow, 0);
			use(gl, programs.thingShadow, dark);
			drawProps(STANDING, programs.thingShadow);

			gl.disable(gl.DEPTH_TEST);
			gl.enable(gl.BLEND);
			gl.blendFunc(gl.ONE, gl.ONE);
			drawInto(gl, streetLight);
			gl.clearColor(0, 0, 0, 1);
			gl.clear(gl.COLOR_BUFFER_BIT);
			shops.forEach((shop, i) => {
				use(gl, programs.pool, { uPool: shop.pool, uRound: 0, uWarm: SLOT_COLORS[3] });
				drawQuads(street.pools[i]);
			});
			use(gl, programs.pool, { uRound: 1 });
			drawQuads(street.lamps);
			gl.disable(gl.BLEND);
			gl.bindTexture(gl.TEXTURE_2D, streetLight.texture);
			gl.generateMipmap(gl.TEXTURE_2D);

			drawInto(gl, size.mirror);
			gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
			drawWorld(scene, common, true);
			gl.bindTexture(gl.TEXTURE_2D, size.mirror.texture);
			gl.generateMipmap(gl.TEXTURE_2D);

			drawInto(gl, size.scene);
			gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
			drawWorld(scene, common, false);
			gl.disable(gl.DEPTH_TEST);
			gl.bindFramebuffer(gl.READ_FRAMEBUFFER, size.scene.frame);
			gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, size.clean.frame);
			gl.blitFramebuffer(0, 0, size.w, size.h, 0, 0, size.w, size.h, gl.COLOR_BUFFER_BIT, gl.NEAREST);

			const { halves } = size;
			let from = size.clean;
			halves.forEach((half, i) => {
				drawInto(gl, half);
				full(programs.shrink, { uPicture: from.texture, uTexel: [1 / from.width, 1 / from.height], uFirst: i === 0 ? 1 : 0 });
				from = half;
			});
			gl.enable(gl.BLEND);
			gl.blendFunc(gl.ONE, gl.ONE);
			for (let i = halves.length - 1; i > 0; i--) {
				drawInto(gl, halves[i - 1]);
				full(programs.grow, { uPicture: halves[i].texture, uTexel: [1 / halves[i].width, 1 / halves[i].height], uShare: 0.78 });
			}
			gl.disable(gl.BLEND);

			const onScreen = ([x, y, z]) => {
				const [across, up, , w] = [0, 1, 2, 3].map((row) => view.matrix[row] * x + view.matrix[4 + row] * y + view.matrix[8 + row] * z + view.matrix[12 + row]);
				return [across / w / 2 + 0.5, up / w / 2 + 0.5];
			};
			const [feet, head] = [0, 1.9].map((up) => onScreen(plus(boardAt, [0, 0, up])));
			const tall = scene.playing ? Math.abs(head[1] - feet[1]) : 0.001;
			drawInto(gl, size.lens);
			full(programs.lens, {
				uKeep: [(feet[0] + head[0]) / 2, (feet[1] + head[1]) / 2, tall * 0.5 * height / width, tall * 0.62],
				uPicture: size.clean.texture, uBloom: halves[0].texture, uCenter: scene.focus, uRush: scene.rush, uTime: time % 10, uBright: scene.bright,
				uTint: scene.flash, uAspect: width / height,
			});
			const uTexel = [1 / size.w, 1 / size.h];
			drawInto(gl, size.smooth);
			full(programs.smooth, { uPicture: size.lens.texture, uTexel });
			drawInto(gl, null);
			full(programs.show, { uPicture: size.smooth.texture, uTexel, uPixel: [1 / width, 1 / height], uTime: time % 10 });
		},
	};
}

/** Puts lit and large triangles first, so a prefix of the mesh is a simpler shop. */
function bigFirst({ position, look, index }) {
	const at = (i, axis) => position[i * 3 + axis];
	const areas = new Float32Array(index.length / 3);
	for (let t = 0; t < areas.length; t++) {
		const [a, b, c] = index.subarray(t * 3, t * 3 + 3);
		const [u, v] = [b, c].map((corner) => [0, 1, 2].map((axis) => at(corner, axis) - at(a, axis)));
		const lit = look[a * 4] > 0 && look[a * 4 + 1] > 0;
		areas[t] = lit ? Infinity : Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2;
	}
	const order = [0.02, 0.004, 0].map((least, i, all) => [...areas.keys()].filter((t) => areas[t] >= least && !(i > 0 && areas[t] >= all[i - 1])));
	const before = index.slice();
	order.flat().forEach((t, i) => index.set(before.subarray(t * 3, t * 3 + 3), i * 3));
	return { rough: order[0].length * 3, far: (order[0].length + order[1].length) * 3 };
}

const REACH = { truck: 0.95, cart: 0.95, tentacle: 0.95, beam: 9, boom: 9, post: 9, basket: 4, bun: 4 };
const GATES = ['gate', 'name0', 'name1', 'name2', 'name3', 'name4', 'name5'];
const SLOTS = new Float32Array(SLOT_COLORS.flat());

function roadShape() {
	const columns = [
		[-6.35, 0.15, 0, 1], [-3.84, 0.15, 0, 1], [-3.84, 0.15, 1, 0], [-3.84, 0, 1, 0], [-3.84, 0, 0, 1], [-1.9, 0, 0, 1], [0, 0, 0, 1], [1.9, 0, 0, 1],
		[3.84, 0, 0, 1], [3.84, 0, -1, 0], [3.84, 0.15, -1, 0], [3.84, 0.15, 0, 1], [6.35, 0.15, 0, 1],
	];
	const rows = [];
	for (let y = -11; y < 129; y += y < 30 ? 1 : 3) rows.push(y);
	const position = [];
	const normal = [];
	const index = [];
	for (const y of rows) {
		for (const [x, z, nx, nz] of columns) {
			position.push(x, y, z);
			normal.push(nx * 127, 0, nz * 127, 0);
		}
	}
	const wide = columns.length;
	for (let r = 0; r < rows.length - 1; r++) {
		for (let c = 0; c < wide - 1; c++) {
			const [a, b] = [r * wide + c, (r + 1) * wide + c];
			if (columns[c][0] !== columns[c + 1][0] || columns[c][1] !== columns[c + 1][1]) index.push(a, a + 1, b + 1, a, b + 1, b);
		}
	}
	return { position: new Float32Array(position), normal: new Int8Array(normal), index: new Uint32Array(index) };
}
