// A thin layer over WebGL2: programs, pictures, meshes.

export const PLACES = { position: 0, normal: 1, uv: 2, look: 3, bones: 4, weights: 5, comb: 6, row0: 7, row1: 8, row2: 9, tintA: 10, tintB: 11 };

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
	if (image.width > largest) {
		const small = await createImageBitmap(blob, { ...options, resizeWidth: largest, resizeHeight: Math.round((image.height * largest) / image.width), resizeQuality: 'high' });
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
	if (sharp) gl.texParameterf(gl.TEXTURE_2D, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 8);
	image.close();
	return texture;
}


const SHAPES = { position: [3, false], normal: [4, true], uv: [2, true], look: [4, false], bones: [4, false], weights: [4, true], comb: [4, true] };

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


/** format: 'hdr' (half floats) or 'depth'. `samples` above 1 draws into buffers that must be resolved. */
export function makeTarget(gl, width, height, { format = 'hdr', samples = 1, mips = false, depth = false } = {}) {
	const target = { width, height, frame: gl.createFramebuffer(), owned: [] };
	gl.bindFramebuffer(gl.FRAMEBUFFER, target.frame);
	if (format === 'depth') {
		target.texture = blankTexture(gl, width, height, gl.DEPTH_COMPONENT24, 1);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
		gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, target.texture, 0);
	} else if (samples > 1) {
		target.owned.push(renderbuffer(gl, width, height, gl.RGBA16F, samples, gl.COLOR_ATTACHMENT0));
	} else {
		target.levels = mips ? Math.floor(Math.log2(Math.max(width, height))) + 1 : 1;
		target.texture = blankTexture(gl, width, height, gl.RGBA16F, target.levels);
		gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, target.texture, 0);
	}
	if (depth) target.owned.push(renderbuffer(gl, width, height, gl.DEPTH_COMPONENT24, samples, gl.DEPTH_ATTACHMENT));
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
	for (const buffer of target.owned) gl.deleteRenderbuffer(buffer);
}

export function drawInto(gl, target) {
	gl.bindFramebuffer(gl.FRAMEBUFFER, target?.frame ?? null);
	gl.viewport(0, 0, target?.width ?? gl.drawingBufferWidth, target?.height ?? gl.drawingBufferHeight);
}
