// The little linear algebra the 3D street needs. Axes: x right, y ahead, z up. Matrices are column by column.

export function perspective(fovY, aspect, near, far) {
	const f = 1 / Math.tan(fovY / 2);
	return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, (2 * far * near) / (near - far), 0]);
}

export function orthographic(halfWide, halfHigh, near, far) {
	return new Float32Array([1 / halfWide, 0, 0, 0, 0, 1 / halfHigh, 0, 0, 0, 0, -2 / (far - near), 0, 0, 0, -(far + near) / (far - near), 1]);
}

export function lookAt(eye, target, roll = 0, up = [Math.sin(roll), 0, Math.cos(roll)]) {
	const back = unit([eye[0] - target[0], eye[1] - target[1], eye[2] - target[2]]);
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
	const size = Math.hypot(v[0], v[1], v[2]) || 1;
	return [v[0] / size, v[1] / size, v[2] / size];
}


export function turnAbout(axis, angle) {
	const s = Math.sin(angle / 2);
	return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(angle / 2)];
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

/** Three rows of a 3 by 4 matrix: turn, scale (one for each axis), then move. Written into `out` at `at`. */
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
