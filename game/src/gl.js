// A thin layer over WebGL2: programs, pictures, meshes.

export const PLACES = { position: 0, normal: 1, uv: 2, look: 3, bones: 4, weights: 5, comb: 6, row0: 7, row1: 8, row2: 9, tintA: 10, tintB: 11, part: 12 };

export function makeProgram(gl, name, shared, vertex, fragment) {
	const program = gl.createProgram();
	for (const [kind, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
		const shader = gl.createShader(kind);
		gl.shaderSource(shader, `#version 300 es\nprecision highp float;\nprecision highp sampler2DShadow;\n${shared}${source}`);
		gl.compileShader(shader);
		gl.attachShader(program, shader);
	}
	for (const [attribute, place] of Object.entries(PLACES)) gl.bindAttribLocation(program, place, attribute);
	gl.linkProgram(program);
	if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
		const logs = gl.getAttachedShaders(program).map((shader) => gl.getShaderInfoLog(shader));
		throw new Error(`${name}: ${gl.getProgramInfoLog(program)} ${logs.join(' ')}`);
	}
	const uniforms = {};
	const samplers = [];
	for (let i = 0; i < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i++) {
		const { name: full, type } = gl.getActiveUniform(program, i);
		const key = full.replace('[0]', '');
		uniforms[key] = { at: gl.getUniformLocation(program, full), type };
		if ([gl.SAMPLER_2D, gl.SAMPLER_2D_SHADOW].includes(type)) samplers.push(key);
	}
	return { program, uniforms, samplers };
}

export function use(gl, { program, uniforms, samplers }, ...groups) {
	gl.useProgram(program);
	for (const values of groups) {
		for (const [name, value] of Object.entries(values)) {
			const uniform = uniforms[name];
			if (!uniform) continue;
			const { at, type } = uniform;
			const unit = samplers.indexOf(name);
			if (unit >= 0) {
				gl.activeTexture(gl.TEXTURE0 + unit);
				gl.bindTexture(gl.TEXTURE_2D, value);
				gl.uniform1i(at, unit);
			} else if (type === gl.FLOAT) gl.uniform1f(at, value);
			else if (type === gl.FLOAT_VEC2) gl.uniform2fv(at, value);
			else if (type === gl.FLOAT_VEC3) gl.uniform3fv(at, value);
			else if (type === gl.FLOAT_VEC4) gl.uniform4fv(at, value);
			else if (type === gl.FLOAT_MAT4) gl.uniformMatrix4fv(at, false, value);
			else gl.uniform1i(at, value);
		}
	}
}


/** Reads a .bin made by art/studio.py: the length of a JSON index, the index, then arrays. */
export async function loadArrays(url) {
	const data = await (await loadFile(url)).arrayBuffer();
	const size = new DataView(data).getUint32(0, true);
	const info = JSON.parse(new TextDecoder().decode(new Uint8Array(data, 4, size)));
	const kinds = { f32: Float32Array, u32: Uint32Array, u16: Uint16Array, i16: Int16Array, u8: Uint8Array, i8: Int8Array };
	const arrays = {};
	for (const [name, { type, per, at, count }] of Object.entries(info.arrays)) arrays[name] = new kinds[type](data, 4 + size + at, count * per);
	return { info, arrays };
}

async function loadFile(url) {
	const reply = await fetch(url);
	if (!reply.ok) throw new Error(`${url}: ${reply.status}`);
	return reply;
}

export async function loadPicture(gl, url, { srgb = true, repeat = false, largest = 4096 } = {}) {
	const blob = await (await loadFile(url)).blob();
	const options = { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' };
	let image = await createImageBitmap(blob, options);
	const maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE) || 2048;
	const cap = Math.min(largest, maxTex);
	if (image.width > cap || image.height > cap) {
		const ratio = Math.min(cap / image.width, cap / image.height);
		const small = await createImageBitmap(blob, { ...options, resizeWidth: Math.max(1, Math.round(image.width * ratio)), resizeHeight: Math.max(1, Math.round(image.height * ratio)), resizeQuality: 'high' });
		image.close();
		image = small;
	}
	const texture = gl.createTexture();
	gl.bindTexture(gl.TEXTURE_2D, texture);
	const levels = Math.floor(Math.log2(Math.max(image.width, image.height))) + 1;
	gl.texStorage2D(gl.TEXTURE_2D, levels, srgb ? gl.SRGB8_ALPHA8 : gl.RGBA8, image.width, image.height);
	gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, image);
	gl.generateMipmap(gl.TEXTURE_2D);
	sampleBy(gl, levels, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE);
	const sharp = gl.getExtension('EXT_texture_filter_anisotropic');
	if (sharp) gl.texParameterf(gl.TEXTURE_2D, sharp.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(16, gl.getParameter(sharp.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
	image.close();
	return texture;
}


const SHAPES = { position: [3, false], normal: [4, true], uv: [2, true], look: [4, false], bones: [4, false], weights: [4, true], comb: [4, true], part: [4, false] };

/** Arrays by attribute name, with `index`. `instanced` leaves room for three rows of a matrix and two tints. */
export function makeMesh(gl, arrays, instanced = false) {
	const vao = gl.createVertexArray();
	gl.bindVertexArray(vao);
	for (const [name, array] of Object.entries(arrays)) {
		if (!SHAPES[name]) continue;
		const [per, unit] = SHAPES[name];
		const type = { Float32Array: gl.FLOAT, Uint16Array: gl.UNSIGNED_SHORT, Uint8Array: gl.UNSIGNED_BYTE, Int8Array: gl.BYTE }[array.constructor.name];
		gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
		gl.bufferData(gl.ARRAY_BUFFER, array, gl.STATIC_DRAW);
		gl.enableVertexAttribArray(PLACES[name]);
		if (name === 'bones') gl.vertexAttribIPointer(PLACES[name], per, type, 0, 0);
		else gl.vertexAttribPointer(PLACES[name], per, type, unit, 0, 0);
	}
	const mesh = { vao, count: arrays.index?.length ?? arrays.position.length / 3, indexed: Boolean(arrays.index) };
	if (arrays.index) {
		gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
		gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, arrays.index, gl.STATIC_DRAW);
	}
	if (instanced) {
		mesh.instances = gl.createBuffer();
		gl.bindBuffer(gl.ARRAY_BUFFER, mesh.instances);
		['row0', 'row1', 'row2', 'tintA', 'tintB'].forEach((name, i) => {
			gl.enableVertexAttribArray(PLACES[name]);
			gl.vertexAttribPointer(PLACES[name], 4, gl.FLOAT, false, 80, i * 16);
			gl.vertexAttribDivisor(PLACES[name], 1);
		});
	}
	gl.bindVertexArray(null);
	return mesh;
}

export function drawInstances(gl, mesh, list, count, first = 0, length = mesh.count) {
	if (!count) return;
	gl.bindVertexArray(mesh.vao);
	gl.bindBuffer(gl.ARRAY_BUFFER, mesh.instances);
	gl.bufferData(gl.ARRAY_BUFFER, list.subarray(0, count * 20), gl.DYNAMIC_DRAW);
	if (mesh.indexed) gl.drawElementsInstanced(gl.TRIANGLES, length, gl.UNSIGNED_INT, first * 4, count);
	else gl.drawArraysInstanced(gl.TRIANGLES, first, length, count);
}


/** format: 'hdr' (half floats), 'screen' (as it will be shown) or 'depth'. `samples` above 1 draws into buffers that must be resolved. depth: 'read' keeps it as a picture. */
export function makeTarget(gl, width, height, { format = 'hdr', samples = 1, mips = false, depth = false } = {}) {
	const maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE) || 2048;
	width = Math.max(1, Math.min(width, maxTex));
	height = Math.max(1, Math.min(height, maxTex));
	samples = Math.max(1, Math.min(samples, gl.getParameter(gl.MAX_SAMPLES) || 1));
	const colorFormat = format === 'screen' ? gl.RGBA8 : gl.RGBA16F;
	const target = { width, height, frame: gl.createFramebuffer(), owned: [] };
	gl.bindFramebuffer(gl.FRAMEBUFFER, target.frame);
	if (format === 'depth') {
		target.texture = blankTexture(gl, width, height, gl.DEPTH_COMPONENT24, 1);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
		gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, target.texture, 0);
	} else if (samples > 1) {
		target.owned.push(renderbuffer(gl, width, height, colorFormat, samples, gl.COLOR_ATTACHMENT0));
	} else {
		target.levels = mips ? Math.floor(Math.log2(Math.max(width, height))) + 1 : 1;
		target.texture = blankTexture(gl, width, height, colorFormat, target.levels);
		gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, target.texture, 0);
	}
	if (depth === 'read') {
		target.depth = blankTexture(gl, width, height, gl.DEPTH_COMPONENT24, 1);
		for (const name of ['MIN_FILTER', 'MAG_FILTER']) gl.texParameteri(gl.TEXTURE_2D, gl['TEXTURE_' + name], gl.NEAREST);
		gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, target.depth, 0);
	} else if (depth) target.owned.push(renderbuffer(gl, width, height, gl.DEPTH_COMPONENT24, samples, gl.DEPTH_ATTACHMENT));
	return target;
}

function blankTexture(gl, width, height, format, levels) {
	const texture = gl.createTexture();
	gl.bindTexture(gl.TEXTURE_2D, texture);
	gl.texStorage2D(gl.TEXTURE_2D, levels, format, width, height);
	sampleBy(gl, levels, gl.CLAMP_TO_EDGE);
	return texture;
}

function sampleBy(gl, levels, wrap) {
	const set = (name, value) => gl.texParameteri(gl.TEXTURE_2D, gl['TEXTURE_' + name], value);
	set('MIN_FILTER', levels > 1 ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
	set('MAG_FILTER', gl.LINEAR);
	set('WRAP_S', wrap);
	set('WRAP_T', wrap);
}

function renderbuffer(gl, width, height, format, samples, point) {
	const buffer = gl.createRenderbuffer();
	gl.bindRenderbuffer(gl.RENDERBUFFER, buffer);
	if (samples > 1) gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, format, width, height);
	else gl.renderbufferStorage(gl.RENDERBUFFER, format, width, height);
	gl.framebufferRenderbuffer(gl.FRAMEBUFFER, point, gl.RENDERBUFFER, buffer);
	return buffer;
}

export function dropTarget(gl, target) {
	if (!target) return;
	gl.deleteFramebuffer(target.frame);
	if (target.texture) gl.deleteTexture(target.texture);
	if (target.depth) gl.deleteTexture(target.depth);
	for (const buffer of target.owned) gl.deleteRenderbuffer(buffer);
}

export function drawInto(gl, target) {
	gl.bindFramebuffer(gl.FRAMEBUFFER, target?.frame ?? null);
	gl.viewport(0, 0, target?.width ?? gl.drawingBufferWidth, target?.height ?? gl.drawingBufferHeight);
}

// The little linear algebra the 3D street needs. Axes: x right, y ahead, z up. Matrices are column by column.

export function perspective(fovY, aspect, near, far) {
	const f = 1 / Math.tan(fovY / 2);
	return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, (2 * far * near) / (near - far), 0]);
}

export function orthographic(halfWide, halfHigh, near, far) {
	return new Float32Array([1 / halfWide, 0, 0, 0, 0, 1 / halfHigh, 0, 0, 0, 0, -2 / (far - near), 0, 0, 0, -(far + near) / (far - near), 1]);
}

export function lookAt(eye, target, roll = 0, up = [Math.sin(roll), 0, Math.cos(roll)]) {
	const back = unit(plus(eye, target, -1));
	const right = unit(cross(up, back));
	const over = cross(back, right);
	return new Float32Array([
		right[0], over[0], back[0], 0, right[1], over[1], back[1], 0, right[2], over[2], back[2], 0,
		-dot(right, eye), -dot(over, eye), -dot(back, eye), 1,
	]);
}

export function times(a, b) {
	const out = new Float32Array(16);
	for (let c = 0; c < 4; c++) {
		for (let r = 0; r < 4; r++) {
			let sum = 0;
			for (let k = 0; k < 4; k++) sum += a[k * 4 + r] * b[c * 4 + k];
			out[c * 4 + r] = sum;
		}
	}
	return out;
}

/** a, and b so many times over. */
export const plus = (a, b, by = 1) => a.map((v, i) => v + b[i] * by);
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export function unit(v) {
	const size = Math.hypot(...v) || 1;
	return v.map((n) => n / size);
}

export function turnAbout(axis, angle) {
	const s = Math.sin(angle / 2);
	return [...axis.map((n) => n * s), Math.cos(angle / 2)];
}

/** First b, then a. */
export function turnTimes(a, b) {
	return [
		a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
		a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
		a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
		a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
	];
}

export function turned(q, v) {
	const [x, y, z, w] = q;
	const tx = 2 * (y * v[2] - z * v[1]);
	const ty = 2 * (z * v[0] - x * v[2]);
	const tz = 2 * (x * v[1] - y * v[0]);
	return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx];
}

export function turnBetween(a, b) {
	const c = cross(a, b);
	const q = [c[0], c[1], c[2], 1 + dot(a, b)];
	return Math.hypot(...q) < 1e-6 ? [0, 0, 1, 0] : evened(q);
}

/** A rotation again, after its four numbers were mixed with others. */
export function evened(q) {
	const long = Math.hypot(...q);
	return q.map((v) => v / long);
}

/** Three rows of a 3 by 4 matrix: turn, scale, then move. */
export function writeRows(out, at, q, move, sx = 1, sy = sx, sz = sx) {
	const [x, y, z, w] = q;
	out[at] = (1 - 2 * (y * y + z * z)) * sx;
	out[at + 1] = 2 * (x * y - z * w) * sy;
	out[at + 2] = 2 * (x * z + y * w) * sz;
	out[at + 3] = move[0];
	out[at + 4] = 2 * (x * y + z * w) * sx;
	out[at + 5] = (1 - 2 * (x * x + z * z)) * sy;
	out[at + 6] = 2 * (y * z - x * w) * sz;
	out[at + 7] = move[1];
	out[at + 8] = 2 * (x * z - y * w) * sx;
	out[at + 9] = 2 * (y * z + x * w) * sy;
	out[at + 10] = (1 - 2 * (x * x + y * y)) * sz;
	out[at + 11] = move[2];
}
