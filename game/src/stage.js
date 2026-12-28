// Draws the 3D street: shadows, road light, mirror world, scene, lens.
import { drawInstances, drawInto, dropTarget, loadArrays, loadPicture, makeMesh, makeProgram, makeTarget, use } from './gl.js';
import { createPupMoves } from './pupMoves.js';
import { Instances, SHOP_KINDS, STANDING, createStreet } from './street.js';
import { RUSH, SLOT_COLORS, lookOf, scaled } from './palette.js';
import { lookAt, orthographic, plus, times, turnAbout, turnTimes, turned, unit } from './matrix.js';
import * as glsl from './shaders.js';

const KEY_FROM = unit([-0.42, -0.62, 0.86]);
const BOX_SIZE = 0.46;
const BOX_STEP = 0.262;

export async function createStage(canvas, onProgress = () => {}) {
	const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, powerPreference: 'high-performance' });
	if (!gl) throw new Error('This browser has no WebGL2.');
	if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) throw new Error('This device cannot draw in high range.');
	gl.getExtension('OES_texture_float_linear');
	const small = Math.min(window.innerWidth, window.innerHeight) < 600;

	const programs = {};
	for (const [name, vertex, fragment] of [
		['thing', 'THING', 'THING'], ['thingShadow', 'THING', 'DARK'], ['pup', 'PUP', 'PUP'], ['pupShadow', 'PUP', 'DARK'], ['pool', 'POOL', 'POOL'], ['road', 'ROAD', 'ROAD'],
		['sky', 'FULL', 'SKY'], ['tower', 'TOWER', 'TOWER'], ['sprite', 'SPRITE', 'SPRITE'], ['shrink', 'FULL', 'SHRINK'], ['grow', 'FULL', 'GROW'], ['lens', 'FULL', 'LENS'],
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
	const [pup, moves, props, propsColor, propsLight, skin, surface, relief, roadColor, roadRelief, ...shopParts] = await Promise.all([
		arrays('pup'), arrays('moves'), arrays('props'), picture('props'), picture('props-light', flat),
		picture('pup-skin'), picture('pup-surface', flat), picture('pup-relief', flat),
		picture('road', { repeat: true }), picture('road-relief', { srgb: false, repeat: true }),
		...Array.from({ length: SHOP_KINDS }, (_, i) => [arrays(`shop${i}`), picture(`shop${i}`), picture(`shop${i}-light`, flat), picture(`shop${i}-pool`, flat)]).flat(),
	]);
	const shops = Array.from({ length: SHOP_KINDS }, (_, i) => {
		const [mesh, color, light, pool] = shopParts.slice(i * 4, i * 4 + 4);
		const parts = bigFirst(mesh.arrays);
		return { mesh: makeMesh(gl, mesh.arrays, true), parts, color, light, pool };
	});
	const propMesh = makeMesh(gl, props.arrays, true);
	const pupMesh = makeMesh(gl, pup.arrays);
	const bare = pup.info.bare;
	const road = makeMesh(gl, roadShape());
	const loose = makeMesh(gl, { position: new Float32Array(3) }, true); // sprites, pools and towers make their own corners
	const nothing = gl.createVertexArray();

	const move = createPupMoves(pup.info, moves);
	const street = createStreet();
	const sprites = new Instances(256);
	const shadow = makeTarget(gl, 1024, 2048, { format: 'depth' });
	const streetLight = makeTarget(gl, 128, 1024, { mips: true });
	const stack = Array.from({ length: 5 }, () => ({ at: null, speed: [0, 0, 0] }));
	let size = null;

	function fit(width, height, quality) {
		const key = `${width}x${height}@${quality}`;
		if (size?.key === key) return;
		if (size) for (const target of [size.scene, size.clean, size.mirror, ...size.halves]) dropTarget(gl, target);
		const w = Math.max(2, Math.round(width * quality));
		const h = Math.max(2, Math.round(height * quality));
		const samples = Math.min(quality < 0.7 ? 2 : 4, gl.getParameter(gl.MAX_SAMPLES));
		size = { key, w, h, scene: makeTarget(gl, w, h, { samples, depth: true }), clean: makeTarget(gl, w, h), mirror: makeTarget(gl, w >> 1, h >> 1, { mips: true, depth: true }), halves: [] };
		for (let i = 1; i <= 6; i++) size.halves.push(makeTarget(gl, Math.max(2, w >> i), Math.max(2, h >> i)));
	}

	function full(program, values) {
		use(gl, program, values);
		gl.bindVertexArray(nothing);
		gl.drawArrays(gl.TRIANGLES, 0, 3);
	}

	function drawProps(kinds, program) {
		for (const kind of kinds) {
			use(gl, program, { uReach: REACH[kind] ?? 1.75 });
			const { first, count } = props.info.things[kind];
			drawInstances(gl, propMesh, street.things[kind].data, street.things[kind].count, first, count);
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
		const { pupShown, playing } = scene;
		gl.enable(gl.DEPTH_TEST);
		gl.enable(gl.CULL_FACE);
		gl.frontFace(mirrored ? gl.CW : gl.CCW);
		const values = { ...common, uMirror: mirrored ? -1 : 1 };
		if (pupShown) drawPup({ ...values, uRim: common.uRimColor, uFlash: scene.pupFlash, uWind: scene.wind }, programs.pup, mirrored ? 0 : scene.shells);
		use(gl, programs.thing, values, { uIsShop: 0, uColor: propsColor, uBaked: propsLight, uSlots: SLOTS, uGlow: 1 });
		drawProps(playing ? [...STANDING, 'lanterns', 'airship', ...GATES] : ['box', 'lanterns', 'airship'], programs.thing);
		use(gl, programs.thing, { uIsShop: 1 });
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

	function sway(dt, count) {
		const { at, turn, shown } = move.tray;
		const up = turned(turn, [0, 0, 1]);
		const out = [];
		let below = plus(at, up, 0.03);
		for (let i = 0; i < stack.length; i++) {
			const box = stack[i];
			const target = i ? plus(below, up, BOX_STEP) : below;
			if (!box.at || i >= count) {
				box.at = [...target];
				box.speed = [0, 0, 0];
			}
			const steps = Math.max(1, Math.ceil(dt / 0.008));
			for (let n = 0; n < steps && i > 0; n++) {
				for (let a = 0; a < 3; a++) {
					box.speed[a] += ((target[a] - box.at[a]) * 620 - box.speed[a] * 22) * (dt / steps);
					box.at[a] += box.speed[a] * (dt / steps);
				}
			}
			// The stack never strings out across his head.
			const off = plus(box.at, target, -1);
			box.at = plus(target, off, i && Math.min(1, 0.09 / (Math.hypot(...off) + 1e-6)));
			if (i < count && shown) {
				const tilt = i ? [box.at[0] - below[0], box.at[1] - below[1]] : [0, 0];
				const lean = turnTimes(turnAbout([0, 1, 0], tilt[0] * 2.4), turnAbout([1, 0, 0], -tilt[1] * 2.4));
				out.push({ at: box.at, turn: turnTimes(lean, turnTimes(turn, turnAbout([0, 0, 1], i * 0.5))), size: BOX_SIZE * (1 - i * 0.02) });
			}
			below = box.at;
		}
		return out;
	}

	return {
		move, street, sprites, gl,

		draw(scene) {
			const { view, bend, run, time, dt, distance, index, fade, sprint, width, height, quality } = scene;
			fit(width, height, quality);
			const look = lookOf(index, fade);
			street.lay({ look, distance, time, sprint, airship: true, gates: scene.gates });
			if (scene.playing) street.layRun(run, time, scene.hits);
			street.layBoxes([...sway(dt, scene.boxes), ...scene.looseBoxes]);
			const { at: boardAt } = move.board;
			if (scene.turbo > 0.02) street.glowOnRoad(boardAt[0], 1.5, 4, 7, RUSH, scene.turbo * 2.4);
			if (scene.pupShown) street.glowOnRoad(boardAt[0], boardAt[1], 1.5 + boardAt[2] * 0.4, 1.9 + boardAt[2] * 0.4, scene.boardColor, 1.5 / (1 + Math.max(0, boardAt[2]) * 1.4));

			const shadowView = times(orthographic(6.5, 14, 0, 60), lookAt([KEY_FROM[0] * 30, 8 + KEY_FROM[1] * 30, KEY_FROM[2] * 30], [0, 8, 0], 0, [0, 1, 0]));
			const common = {
				uView: view.matrix, uUnview: view.back, uEye: view.eye, uBend: bend, uTime: time, uDistance: distance % 1080,
				uHaze: scaled(look.haze, 1), uAmbient: scaled(look.ambient, 0.42), uSky: scaled(look.middle, 0.8), uKey: scaled(look.key, scene.keyLight), uKeyFrom: KEY_FROM,
				uTop: scaled(look.top, 0.8), uMiddle: scaled(look.middle, 0.75), uLow: scaled(look.low, 0.7),
				uFogDepth: 0.018, uStreet: streetLight.texture, uShadow: shadow.texture, uShadowView: shadowView,
				uSignA: look.signs[0], uSignB: look.trims[0], uRimColor: plus(scaled(look.edges[0], 1.4), RUSH, scene.turbo * 4),
				uEdgeA: sprint ? [1, 0.55, 0.08] : look.edges[0], uEdgeB: sprint ? [1, 0.55, 0.08] : look.edges[1], uLine: sprint ? [1, 0.7, 0.2] : [0.75, 0.8, 1],
				uSprint: sprint ? 1 : 0, uCalm: scene.playing ? 1 : 0.3, uPupX: scene.pup.x, uMoon: unit(scene.moon), uMoonSize: scene.moonSize,
			};

			gl.disable(gl.BLEND);
			gl.enable(gl.DEPTH_TEST);
			gl.disable(gl.CULL_FACE);
			drawInto(gl, shadow);
			gl.clear(gl.DEPTH_BUFFER_BIT);
			const dark = { uView: shadowView, uBend: [0, 0], uMirror: 1, uEye: view.eye };
			if (scene.pupShown) drawPup(dark, programs.pupShadow, 0);
			use(gl, programs.thingShadow, dark);
			drawProps(scene.playing ? STANDING : ['box'], programs.thingShadow);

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

			drawInto(gl, null);
			full(programs.lens, {
				uPicture: size.clean.texture, uBloom: halves[0].texture, uCenter: scene.focus, uRush: scene.rush, uTime: time % 10, uBright: scene.bright,
				uTint: scene.flash, uAspect: width / height, uDim: scene.dim,
			});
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

const REACH = { truck: 0.95, cart: 0.95, beam: 9, boom: 9, post: 9 };
const GATES = ['gate', 'name0', 'name1', 'name2', 'name3', 'name4'];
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
