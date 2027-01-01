// Every shader of the street. World axes: x right, y ahead, z up, in metres.

/** Every value a shader may be handed. */
export const UNIFORMS = `
uniform mat4 uView, uShadowView, uUnview;
uniform vec2 uBend, uTexel, uPixel, uCenter, uHis, uWave;
uniform vec4 uBack, uKeep, uMove, uLamp, uSplash[4], uDent[12];
uniform float uDented, uMirror, uFogDepth, uIsShop, uGlow, uPupX, uReach, uShells, uFurry, uStrands, uFlash, uRound, uDistance, uTime, uSprint, uMoonSize, uFirst, uShare, uRush, uBright, uAspect, uCalm, uDusk, uAloft, uFar, uLit;
uniform vec3 uEye, uHaze, uAmbient, uSky, uKey, uKeyFrom, uSignA, uSignB, uSlots[9], uWind, uRim, uWarm, uLine, uEdgeA, uEdgeB, uMoon, uTop, uMiddle, uLow, uTint, uFire;
uniform sampler2D uStreet, uColor, uBaked, uSkin, uSurface, uRelief, uPool, uRoadColor, uRoadRelief, uReflection, uPicture, uBloom, uGas, uFlame, uDepth, uAir, uWater;
uniform sampler2DShadow uShadow;
uniform vec4 uBones[132];
/** From one at "end" up to nothing at "start", for a start above the end: smoothstep may not be asked for that. */
float fadeBetween(float start, float end, float x) { return 1.0 - smoothstep(end, start, x); }
/** Lights down on the town, so that he and what is after him stand out. Bright signs give way more than dark walls: the detail stays. */
vec3 dusk(vec3 c) {
	// While he rides, more light falls on the town: dark walls gain most and bright signs little. Every shop keeps its own colours.
	c = mix(c, c * 1.7 / (1.0 + 0.9 * max(c.r, max(c.g, c.b))) + mix(uMiddle, uAmbient, 0.5) * 0.10, uLit);
	return c * (1.0 - uDusk) / (1.0 + uDusk * 0.45 * max(c.r, max(c.g, c.b)));
}
`;

/** The road bends away with distance, and can be mirrored in the wet. */
const PLACE = `
vec3 bend(vec3 p) {
	float far = max(p.y, 0.0);
	p.xz += uBend * far * far;
	return p;
}
vec4 place(vec3 p) {
	p.z *= uMirror;
	return uView * vec4(bend(p), 1.0);
}
`;

const LIGHT = `
vec3 streetLight(vec2 at, float blur) {
	return textureLod(uStreet, vec2(at.x / 13.0 + 0.5, (at.y + 10.0) / 140.0), blur).rgb;
}
/** The turbo flame lights what it passes. uLamp: where it burns, and how strongly. */
const vec3 LAMP = vec3(0.10, 0.42, 1.0);
vec3 lampLight(vec3 at, vec3 n) {
	vec3 to = uLamp.xyz - at;
	float square = dot(to, to);
	return LAMP * uLamp.w * max(dot(n, to) / sqrt(square + 0.01) * 0.75 + 0.25, 0.0) / (0.7 + square);
}
/** While he rides, the town steps back: darker, but still neon. */
vec3 calm(vec3 c) {
	vec3 g = vec3(dot(c, vec3(0.3, 0.5, 0.2)));
	return mix(c, mix(g, c, 1.12) * 0.62, uCalm);
}
vec3 fogged(vec3 color, vec3 at, float keep) {
	vec3 toPoint = at - uEye;
	float dist = length(toPoint.xy);
	// Hold mid-distance hazards, lane markings and shop signs crisp; bring in district aerial perspective past ~30 m.
	float nearClear = smoothstep(25.0, 42.0, dist);
	float far = max(dist - 29.0, 0.0);
	float h = max(at.z, 0.0);
	// Mist hugs the wet street and thins overhead so tall towers separate cleanly against the night sky.
	float lowBand = 1.0 - smoothstep(1.5, 20.0, h);
	float density = uFogDepth * (0.64 + 0.52 * lowBand);
	float fog = (1.0 - exp(-pow(max(far * density, 0.0), 1.32))) * nearClear;
	// Blend from deep district horizon haze into cooler upper air without lifting mid-ground shadows to grey.
	vec3 air = mix(uHaze * 0.92, mix(uMiddle, uHaze, 0.42), smoothstep(2.0, 26.0, h));
	// Gentle lunar forward-scatter brightens far mist when looking toward the moon.
	vec3 viewDir = toPoint / max(length(toPoint), 1e-4);
	float moonGlow = pow(max(dot(viewDir, uMoon), 0.0), 5.0) * smoothstep(44.0, 96.0, dist);
	air += mix(vec3(1.0, 0.86, 0.68), uLow, 0.45) * moonGlow * 0.26;
	return mix(color, air, clamp(fog * keep, 0.0, 0.92));
}
`;

const SHADOW = `
// Four bilinear depth comparisons integrate a three-texel tent as the receiver moves.
float shadowAt(vec3 p) {
	vec3 s = (uShadowView * vec4(p, 1.0)).xyz * 0.5 + 0.5;
	if (any(lessThan(s, vec3(0.0))) || any(greaterThan(s, vec3(1.0)))) return 1.0;
	vec2 size = vec2(textureSize(uShadow, 0));
	vec2 f = fract(s.xy * size - 0.5);
	vec2 base = s.xy - f / size;
	vec2 a = 3.0 - 2.0 * f, b = 4.0 - a;
	vec2 lo = base - (1.0 - f) / (a * size);
	vec2 hi = base + (1.0 + f / b) / size;
	float z = s.z - 0.0014;
	return (texture(uShadow, vec3(lo, z)) * a.x * a.y
		+ texture(uShadow, vec3(hi.x, lo.y, z)) * b.x * a.y
		+ texture(uShadow, vec3(lo.x, hi.y, z)) * a.x * b.y
		+ texture(uShadow, vec3(hi, z)) * b.x * b.y) * 0.0625;
}
// Broaden highlights when neighbouring pixels see different surface directions.
float normalSpread(vec3 n) {
	vec3 dx = dFdx(n), dy = dFdy(n);
	return min(0.12, 0.28 * (dot(dx, dx) + dot(dy, dy)));
}
`;

const HASH = `
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p) {
	vec2 i = floor(p), f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float cloud(vec2 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { s += a * noise(p); p = p * 2.03 + 17.1; a *= 0.5; } return s; }
`;

const AROUND = `
vec3 around(vec3 d) {
	float up = d.z;
	vec3 sky = mix(uHaze * 1.3, uSky, smoothstep(0.05, 0.7, up));
	float wall = 1.0 - smoothstep(0.25, 0.75, abs(up - 0.12));
	vec3 neon = mix(uSignA, uSignB, smoothstep(-0.24, 0.24, sin(d.y * 9.0 + d.x * 4.0)));
	float bars = smoothstep(0.55, 0.95, sin(d.y * 21.0) * sin(up * 17.0 + 1.0));
	return sky + neon * (0.25 + 1.7 * bars) * wall * smoothstep(0.15, 0.7, abs(d.x));
}
`;

/**
 * What moves on a house. Every corner carries part = (move, across, along, phase), see MOVES in art/kit.py:
 * 0 still, 1 cloth, 2 a hanging lantern, 3 a fan, 4 light that runs along, 5 a screen, 6 letters that light in turn, 7 a sign that turns, 8 pictures lit in
 * turns, 9 words running through lamps, 10 a board that swings on its hook, 11 something that goes up and comes down.
 * Nothing here blinks faster than twice a second.
 */
// What runs along the shop fronts in lamps: letters seven rows high and five wide, two hexadecimal figures a row; + is a paw.
const LAMPS = {
	' ': '00000000000000', '+': '0A0A11040E1F0E', A: '0E11111F111111', C: '0E11101010110E', D: '1E11111111111E', E: '1F10101E10101F', G: '0E11101711110E', H: '1111111F111111', I: '0E04040404040E',
	K: '11121418141211', L: '1010101010101F', N: '11191513111111', O: '0E11111111110E', P: '1E11111E101010', S: '0F10100E01011E', T: '1F040404040404',
};
const RUNNING = ['HOT NOODLES + OPEN LATE + ', 'ALL NIGHT LONG + GOOD DOG ', 'SNACKS AND TEA + TO GO ++ '].join('');
const row = (letter, i) => parseInt(LAMPS[letter].slice(i * 2, i * 2 + 2), 16);
const packed = (letter, rows) => rows.reduce((bits, i) => bits * 32 + row(letter, i), 0);
const LETTERS = Object.keys(LAMPS).flatMap((letter) => [packed(letter, [0, 1, 2, 3]), packed(letter, [4, 5, 6])]);
const integers = (list) => `int[${list.length}](${list.join(',')})`;

const MOVES = `
const int LETTERS[${LETTERS.length}] = ${integers(LETTERS)};
const int RUNNING[78] = ${integers([...RUNNING].map((letter) => Object.keys(LAMPS).indexOf(letter)))};
/** at: 0 to 1 along the front and up. The words go on by whole lamps. */
vec3 ticker(vec2 at, float message, vec3 a, vec3 b) {
	vec2 dots = vec2(at.x * 180.0, (1.0 - at.y) * 9.0 - 1.0);
	int column = int(mod(floor(dots.x) + floor(uTime * 15.0), 156.0)), line = int(floor(dots.y)), x = column % 6;
	float lit = 0.0;
	if (x < 5 && line >= 0 && line < 7) {
		int bits = LETTERS[RUNNING[int(message * 3.0) * 26 + column / 6] * 2 + (line > 3 ? 1 : 0)];
		lit = float(bits >> (((line > 3 ? 6 : 3) - line) * 5 + 4 - x) & 1);
	}
	vec2 f = abs(fract(dots) - 0.5);
	float near = 1.0 - smoothstep(0.45, 1.1, fwidth(dots.x));
	lit *= 1.0 - smoothstep(0.34, 0.48, max(f.x, f.y)) * near;
	// Too far off to be read, it is a dim band with brighter stretches moving along.
	float band = (0.10 + 0.12 * sin(at.x * 25.0 + uTime * 2.0)) * step(abs(at.y - 0.5), 0.39);
	return b * 0.05 + mix(a / max(max(a.r, a.g), a.b), vec3(1), 0.10) * mix(max(band, 0.02), lit, near) * 2.8;
}
float oval(vec2 p, vec2 c, vec2 r) { return length((p - c) / r) - 1.0; }
float paw(vec2 p) {
	p.x = abs(p.x);
	float d = min(oval(p, vec2(0, -0.26), vec2(0.38, 0.31)), oval(p, vec2(0.48, 0.10), vec2(0.15, 0.20)));
	return min(d, oval(p, vec2(0.18, 0.38), vec2(0.15, 0.21)));
}
/** An advertisement, 7 seconds each: a paw, noodles, milk tea, the beat of the night. at: 0 to 1, from the lower left. */
vec3 advert(vec2 at, float phase, vec3 a, vec3 b) {
	float turn = uTime / 7.0 + phase * 4.0, scene = floor(turn), into = fract(turn);
	float cut = fadeBetween(0.05, 0.0, into) + smoothstep(0.96, 1.0, into);
	at.x += (fract(sin(floor(at.y * 16.0) * 91.7 + scene) * 437.5) - 0.5) * 0.7 * cut;
	vec2 p = (at - 0.5) * vec2(2.0, 4.4);
	a *= 0.8 / max(max(a.r, a.g), a.b); b *= 0.8 / max(max(b.r, b.g), b.b); // the district's hues at full strength
	vec3 light = mix(a, vec3(1), 0.18) * 1.5, warm = vec3(1.5, 0.70, 0.26);
	vec3 c = mix(a * a * 0.10, b * b * 0.55, at.y * at.y);
	int which = int(mod(scene, 4.0));
	if (which == 0) {
		float beat = 1.0 + 0.07 * sin(uTime * 3.0);
		float ring = abs(fract(length(p) * 0.9 - uTime * 0.35) - 0.5);
		c += b * smoothstep(0.42, 0.5, ring) * 0.5;
		c = mix(c, light, fadeBetween(0.06, -0.02, paw(p / 1.25 / beat)));
	} else if (which == 1) {
		vec2 q = p - vec2(0, -0.35);
		float lift = 0.5 + 0.5 * sin(uTime * 1.4);
		float strands = smoothstep(0.35, 0.75, sin(q.x * 34.0 + 2.0 * sin(q.y * 4.0 + uTime * 1.4)));
		c = mix(c, warm * 1.1, strands * step(abs(q.x), 0.30) * step(-0.1, q.y) * step(q.y, 0.55 + 0.45 * lift));
		c = mix(c, warm * 0.55, step(abs(q.y - 0.62 - 0.45 * lift - q.x * 0.22), 0.035) * step(-0.45, q.x));
		c = mix(c, light, step(length(q / vec2(0.80, 0.78)), 1.0) * step(q.y, 0.0));
		c = mix(c, a * 0.6, fadeBetween(0.03, 0.0, abs(q.y + 0.20 + 0.05 * sin(q.x * 18.0))) * step(abs(q.x), 0.70));
		float steam = fadeBetween(0.10, 0.0, abs(abs(q.x) - 0.52 + 0.10 * sin(q.y * 5.0 - uTime * 2.0)));
		c += light * steam * smoothstep(0.1, 0.4, q.y) * fadeBetween(1.7, 0.6, q.y) * 0.35;
	} else if (which == 2) {
		vec2 q = p - vec2(0, -0.10);
		float half_ = 0.44 + 0.10 * q.y;
		float cup = step(abs(q.x), half_) * step(abs(q.y), 0.95);
		c = mix(c, mix(warm * 0.75, light, smoothstep(-0.3, 0.8, q.y + 0.06 * sin(q.x * 9.0 + uTime * 2.0))), cup);
		vec2 cell = vec2(q.x * 4.5, q.y * 4.5 + uTime * 0.5), id = floor(cell);
		float pearl = length(fract(cell) - 0.5 - 0.18 * sin(id * 7.0 + uTime));
		c = mix(c, vec3(0.05, 0.02, 0.06), fadeBetween(0.34, 0.28, pearl) * cup * step(q.y, -0.10));
		c = mix(c, b, step(abs(q.x - 0.10 - (q.y - 0.95) * 0.18), 0.06) * step(0.95, q.y) * step(q.y, 1.65));
		c = mix(c, light, step(abs(q.y - 0.98), 0.05) * step(abs(q.x), 0.62));
	} else {
		float column = floor((at.x) * 9.0);
		float high = 0.30 + 0.22 * sin(uTime * 2.1 + column * 1.7) + 0.16 * sin(uTime * 3.3 + column * 2.9);
		float bar = step(0.18, fract(at.x * 9.0)) * step(at.y, high) * step(0.25, fract(at.y * 24.0));
		c = mix(c, mix(a, light, at.y / 0.6), bar);
		c = mix(c, light, fadeBetween(0.05, -0.02, paw((p - vec2(0, 1.15)) / 0.7)));
	}
	float way = fract(at.x * 3.0 - abs(at.y - 0.045) * 8.0 - uTime * 0.5);
	if (at.y < 0.09) c = mix(b * 0.25, light, step(0.55, way) * 0.8);
	// Lamps in rows, as long as they are large enough to be seen, and a band that wanders down.
	vec2 dots = at * vec2(48.0, 112.0);
	float near = fadeBetween(0.7, 0.25, fwidth(dots.y));
	vec2 f = abs(fract(dots) - 0.5);
	c *= mix(0.80, 1.15 * fadeBetween(0.52, 0.34, max(f.x, f.y)), near);
	return c * (0.92 + 0.16 * fadeBetween(0.12, 0.0, abs(fract(at.y + uTime * 0.13) - 0.5)));
}
`;

export const THING_VERTEX = `
${PLACE}
in vec3 position; in vec4 normal; in vec2 uv; in vec4 look; in vec4 part;
flat out vec4 vPart; out vec2 vOnPart; flat out float vHouse;
/** Signs that turn: about 10 seconds a round. */
vec2 spun(vec2 v) {
	float turn = uTime * (0.55 + 0.25 * part.w / 255.0) + part.w;
	return vec2(v.x * cos(turn) - v.y * sin(turn), v.x * sin(turn) + v.y * cos(turn));
}
/** Wind: cloth is held at its upper edge, a lantern swings as a whole. */
vec3 blown(vec3 p) {
	float along = part.z / 255.0, phase = part.w / 255.0 * 6.283;
	if (part.x == 1.0) {
		float gust = sin(uTime * 1.9 + phase + p.y * 1.3) + 0.5 * sin(uTime * 3.7 + phase * 2.0 + p.y * 3.1);
		p += vec3(0.055 * gust - 0.03, 0.03 * cos(uTime * 1.6 + phase), 0.0) * along;
	} else if (part.x == 2.0) p.xy += vec2(sin(uTime * 1.3 + phase), 0.7 * cos(uTime * 1.1 + phase)) * 0.05 * along;
	else if (part.x == 7.0) {
		vec2 shaft = vec2(-0.01 * part.y, 0.04 * part.z);
		p.xy = shaft + spun(p.xy - shaft);
	} else if (part.x == 10.0) {
		vec2 hook = vec2(0.04, 0.06) * part.yz, hung = p.yz - hook;
		float tilt = 0.09 * sin(uTime * 1.7 + phase) + 0.03 * sin(uTime * 2.9 + phase * 2.0);
		p.yz = hook + hung + vec2(-hung.y, hung.x) * tilt;
	} else if (part.x == 11.0) p.xz += vec2(-0.6, 0.6) / 255.0 * part.yz * (0.5 - 0.5 * cos(uTime * 1.5 + phase));
	return p;
}
in vec4 row0; in vec4 row1; in vec4 row2; in vec4 tintA; in vec4 tintB;
/** What was thrown at a shop front presses it flat: an awning folds down along the wall, as long as it was. A dent without length is where a lamp post stood. */
vec3 pressed(vec3 at) {
	for (int i = 0; i < 12; i++) {
		if (float(i) >= uDented) break;
		vec4 dent = uDent[i];
		if (at.x * dent.x < 0.0) continue;
		if (dent.y == dent.z) {
			if (part.x == 13.0 && abs(at.y - dent.y) < 1.0) at = vec3(sign(dent.x) * 4.15, dent.y, 0.1);
			continue;
		}
		float out_ = 6.2 - abs(at.x), kept = (6.2 - abs(dent.x)) * (0.55 + 0.45 * fract(sin(dot(floor(at.yz * 9.0), vec2(12.99, 78.23))) * 437.58));
		if (part.x == 13.0 || at.y < dent.y || at.y > dent.z || at.z > dent.w || out_ < kept) continue;
		if (at.z > 1.9) at.z -= 0.9 * sqrt(max(out_ * out_ - kept * kept, 0.0));
		else at.z = mix(0.15, at.z, 0.7);
		at.x = sign(at.x) * (6.2 - kept);
	}
	return at;
}
out vec3 vAt; out vec3 vNormal; out vec2 vUv; flat out vec4 vLook; flat out vec4 vTintA; flat out vec4 vTintB;
void main() {
	vec4 p = vec4(blown(position), 1.0);
	vPart = part; vOnPart = part.yz / 255.0;
	vHouse = fract(sin(floor((row1.w + uDistance) / 10.0 + 0.5) * 12.99 + sign(row0.w) * 4.1) * 437.58);
	vAt = vec3(dot(row0, p), dot(row1, p), dot(row2, p));
	if (uIsShop > 0.5) vAt = pressed(vAt);
	vec3 n = vec3(part.x == 7.0 ? spun(normal.xy) : normal.xy, normal.z);
	vNormal = vec3(dot(row0.xyz, n), dot(row1.xyz, n), dot(row2.xyz, n));
	vUv = uv; vLook = look; vTintA = tintA; vTintB = tintB;
	gl_Position = place(vAt);
}`;

export const THING_FRAGMENT = `
${LIGHT}${AROUND}${SHADOW}${MOVES}
in vec3 vAt; in vec3 vNormal; in vec2 vUv; in vec2 vOnPart; flat in vec4 vLook; flat in vec4 vTintA; flat in vec4 vTintB; flat in vec4 vPart; flat in float vHouse;
out vec4 color;
// Derives subtle surface relief from albedo brightness differences without extra texture reads.
vec3 shopBump(vec3 n, vec3 p, float lum, float strength) {
	vec3 px = dFdx(p), py = dFdy(p);
	vec3 r1 = cross(py, n), r2 = cross(n, px);
	float det = dot(px, r1);
	// Fade out where pixels span wide world areas so distant walls and narrow mobile screens never shimmer.
	float crisp = fadeBetween(0.062, 0.014, max(length(px), length(py)));
	vec3 grad = (r1 * dFdx(lum) + r2 * dFdy(lum)) / max(abs(det), 1e-8) * sign(det);
	float mag = length(grad);
	grad *= min(mag, 1.8) / max(mag, 1e-5);
	return normalize(n - grad * (strength * crisp));
}
// Adds rain-damp wall bases, downward runoff streaks, micro-bump, elongated sign reflections, glass parallax and warmer interiors for shops.
void shadeShopSurface(vec3 at, vec3 toEye, float power, float metal, vec3 baked, vec3 tintA, vec3 tintB, inout vec3 n, inout vec3 albedo, inout float rough, out vec3 light, out vec3 extraSpec) {
	extraSpec = vec3(0.0);
	float mainPass = step(0.0, uMirror);
	float nearShop = fadeBetween(32.0, 9.0, length(uEye - at)) * mainPass;
	float wy = at.y + uDistance;
	float vert = fadeBetween(0.62, 0.15, abs(n.z));
	bool isGlass = power <= 0.0 && rough < 0.16 && metal < 0.1 && vert > 0.5;
	// Push subtle micro-relief into bricks, plaster, tiles and wood, leaving smooth glass and lit signs flat.
	vec3 rugged = shopBump(n, at, dot(albedo, vec3(0.299, 0.587, 0.114)), mix(0.065, 0.125, smoothstep(0.20, 0.65, rough)) * nearShop);
	if (power <= 0.0 && !isGlass && nearShop > 0.01) n = rugged;
	// Rain splash darkens and polishes the wall foot while slow water streaks trickle down vertical facades.
	float splashH = 1.05 + 0.24 * sin(wy * 1.7 + at.x * 0.9) + 0.14 * sin(wy * 4.3);
	float damp = fadeBetween(splashH, 0.18, at.z) * vert;
	float flow = 0.5 + 0.5 * sin(at.z * 3.8 + uTime * 2.4 + sin(wy * 5.2) * 3.1);
	float runoff = smoothstep(0.60, 0.96, 0.5 + 0.5 * sin(wy * 9.0 + sin(wy * 2.7) * 2.0)) * (0.45 + 0.55 * flow * mainPass) * fadeBetween(4.4, 0.6, at.z) * vert;
	if (power <= 0.0 && !isGlass) {
		albedo *= 1.0 - damp * 0.22 * (1.0 - metal);
		rough = mix(rough, min(rough, 0.18), clamp(damp * 0.78 + runoff * 0.30, 0.0, 0.88));
	}
	// Warm interior bounce stays subordinate to road hazards, snack boxes, and owl stalls during gameplay.
	float groundLift = fadeBetween(4.8, 0.5, at.z);
	float quiet = mix(1.0, 0.56, uCalm);
	vec3 bounce = groundLift > 0.01 ? streetLight(at.xy, 2.5) : vec3(0.0);
	light = (baked.r * tintA * 1.15 + baked.g * tintB * 1.15 + baked.b * uSlots[3] * 1.75) * quiet;
	light += uSlots[3] * smoothstep(0.02, 0.22, baked.b) * 0.09 * quiet + bounce * (0.26 * groundLift * quiet);
	light += uAmbient * (mix(0.46, 0.56, groundLift) + 0.36 * n.z) + uSky * 0.26 * max(n.z, 0.0);
	float fShop = clamp(dot(n, toEye), 0.0, 1.0);
	// Elongated vertical neon reflections on rain-damp walls, glazed tiles and glass using a cheap rational lobe.
	if (power <= 0.0 && vert > 0.1 && mainPass > 0.5) {
		vec3 hVec = normalize(toEye + normalize(vec3(-sign(at.x) * 0.35, -0.35, 0.85)));
		vec3 tH = normalize(cross(vec3(0.0, 0.0, 1.0), n) + vec3(0.0, 1e-4, 0.0));
		float dh = dot(hVec, tH), dv = dot(hVec, cross(n, tH));
		float stretch = 1.0 / (1.0 + dh * dh * 24.0 + dv * dv * 3.6);
		float fres = 0.08 + 0.92 * pow(1.0 - fShop, 4.0);
		vec3 signWash = baked.r * tintA + baked.g * tintB + bounce * 0.45;
		float gloss = (1.0 - rough) * (1.0 - rough);
		extraSpec += signWash * stretch * stretch * gloss * (0.28 + 0.72 * fres) * vert * (isGlass ? 0.85 : 0.65);
	}
	// Subtle recessed interior parallax and exterior sheen on storefront glass panes.
	if (isGlass && mainPass > 0.5) {
		float fGlass = max(fShop, 0.25);
		vec3 inside = at - toEye * (0.55 / fGlass);
		float iy = inside.y + uDistance;
		float shelf = fadeBetween(0.07, 0.0, abs(fract(inside.z * 1.35) - 0.5) - 0.04);
		float litRoom = smoothstep(0.14, 0.70, dot(albedo, vec3(0.3, 0.5, 0.2)) + baked.b * 0.45);
		float glassBand = fadeBetween(0.12, 0.0, abs(fract(iy * 0.45 + inside.z * 0.65) - 0.5) - 0.02) * nearShop;
		extraSpec += uSlots[3] * (0.12 + 0.10 * (1.0 - shelf)) * (0.72 + 0.28 * sin(iy * 2.2)) * litRoom * nearShop;
		extraSpec += (uSky * 0.45 + uHaze * 0.35) * (0.14 + 0.22 * pow(1.0 - fGlass, 3.0) + 0.12 * glassBand);
	}
}
void main() {
	float passed = uCalm > 0.5 && abs(vAt.x - uPupX) < uReach ? smoothstep(-1.3, -0.2, vAt.y) : 1.0;
	float keep = min(passed, smoothstep(0.6, 1.7, distance(uEye, vAt)));
	// Houses stay whole, but for what hangs between the camera and him while the owls carry him past the street lamps.
	if (uIsShop > 0.5) keep = uAloft > 0.5 && abs(vAt.x - uPupX) < 2.6 && vAt.z > 2.5 ? smoothstep(-0.1, 0.9, vAt.y) : 1.0;
	vec3 n = normalize(vNormal);
	float spread = normalSpread(n);
	float detail = fadeBetween(26.0, 9.0, distance(vAt, uEye)) * step(0.0, uMirror);
	vec3 albedo = texture(uColor, vUv, -0.18 * detail).rgb;
	// Recover small paint and mortar variations, limiting the contrast change along dark outlines.
	vec3 coarse = texture(uColor, vUv, 1.35).rgb;
	vec3 limit = min(albedo, 1.0 - albedo) * 0.13;
	if (vLook.y == 0.0) albedo += clamp((albedo - coarse) * 0.26, -limit, limit) * detail;
	vec3 baked = texture(uBaked, vUv).rgb; baked *= baked * 3.0;
	// A rush order is the same box in blue: its second tint has a negative share.
	bool rush = vTintB.a < 0.0;
	if (rush) albedo = albedo.bgr * vec3(0.22, 0.48, 1.1);
	int slot = int(vLook.x + 0.5);
	vec3 slotColor = slot == 1 ? vTintA.rgb : slot == 2 || rush ? vTintB.rgb : uSlots[slot];
	// Coloured glass in the shops' signs, so that they stay coloured where they are brightest.
	if (uIsShop > 0.5 && slot < 3) slotColor = max(mix(vec3(dot(slotColor, vec3(0.3, 0.5, 0.2))), slotColor, mix(1.30, 1.40, uCalm)), 0.0);
	float power = vLook.y / 32.0;
	float phase = vPart.w / 255.0;
	if (vPart.x == 3.0) {
		vec2 at = vOnPart * 2.0 - 1.0;
		float r = length(at);
		if (r > 1.0) discard;
		albedo = mix(vec3(0.015), vec3(0.16, 0.16, 0.20), max(smoothstep(-0.1, 0.4, sin(atan(at.y, at.x) * 3.0 + r * 1.6 - uTime * (6.0 + 3.0 * phase))), step(r, 0.2)));
	} else if (vPart.x == 4.0) power *= 0.42 + 0.68 * pow(0.5 + 0.5 * cos(6.283 * (vOnPart.y * 2.0 + phase) - uTime * 3.0), 2.0);
	else if (vPart.x == 6.0) {
		float cycle = fract(uTime / 11.0 + vHouse);
		float on = smoothstep(0.0, 0.012, cycle - phase * 0.16) * (1.0 - smoothstep(0.985, 1.0, cycle));
		power *= mix(0.16, 1.0, on);
		albedo *= mix(0.3, 1.0, on);
	} else if (vPart.x == 8.0 && mod(floor(uTime * 2.2 + vHouse * 6.0), vPart.z) != vPart.y) {
		// A tube without current is grey glass.
		power *= 0.05;
		albedo *= 0.12;
	}
	float rough = vLook.z / 255.0, metal = vLook.w / 255.0;
	vec3 toEye = normalize(uEye - vAt);
	vec3 light;
	vec3 shopSpec = vec3(0.0);
	if (uIsShop > 0.5) {
		shadeShopSurface(vAt, toEye, power, metal, baked, vTintA.rgb, vTintB.rgb, n, albedo, rough, light, shopSpec);
	} else {
		// Seen from near, what is painted on a thing also stands out of it, and rain lies on whatever faces the sky.
		float near = fadeBetween(19.0, 6.0, length(uEye - vAt)) * step(0.0, uMirror);
		float grain = dot(albedo, vec3(0.299, 0.587, 0.114));
		vec3 relief = shopBump(n, vAt, grain, mix(0.04, 0.105, smoothstep(0.15, 0.5, rough)) * near);
		if (power <= 0.0 && near > 0.01) {
			float wet = smoothstep(0.35, 0.95, n.z);
			n = relief;
			rough = clamp(rough + (0.35 - grain) * 0.10 * near, 0.04, 1.0) * (1.0 - 0.40 * wet * near);
			albedo *= 1.0 - 0.28 * near * fadeBetween(0.30, 0.0, vAt.z);
		}
		vec3 side = streetLight(vAt.xy + n.xy * vec2(2.6, 3.0), 3.0);
		// What glows on it from afar would wash out its paint from near.
		float held = 1.0 - 0.30 * near;
		light = baked.r * mix(slotColor, vec3(dot(slotColor, vec3(0.34))), 0.25) * 1.0 + baked.g * uSlots[4] * 1.2 + side * 1.7;
		light += uAmbient * (0.9 + 0.5 * n.z);
		light += uKey * max(dot(n, uKeyFrom), 0.0) * shadowAt(vAt);
		// Return a little sky fill to unlit paint, without raising emissive edges.
		light = light * held + uAmbient * 0.12 * fadeBetween(0.6, 0.08, dot(light, vec3(0.333)));
	}
	light += lampLight(vAt, n);
	float gloss = 1.0 - min(1.0, sqrt(rough * rough + spread));
	if (keep < 0.99 && keep < 0.01 + fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(0.0671, 0.00584))))) discard;
	float facing = clamp(dot(n, toEye), 0.0, 1.0);
	vec3 lit = albedo * light * (1.0 - 0.6 * metal);
	float edge = 0.04 + 0.96 * pow(max(1.0 - facing, 0.0), 5.0);
	vec3 shine = around(reflect(-toEye, n)) * mix(vec3(edge), albedo, metal);
	lit += shine * gloss * gloss * (uIsShop > 0.5 ? 0.68 : 0.9) + shopSpec;
	bool isDanger = uIsShop < 0.5 && (slot == 5 || slot == 8 || vTintA.r > max(vTintA.g, vTintA.b) * 1.45);
	bool isDoor = uIsShop < 0.5 && !isDanger && (slot == 7 || vTintA.g > max(vTintA.r, vTintA.b) * 1.35);
	if (power > 0.0) {
		bool tube = rough > 0.25 && rough < 0.32 && dot(albedo, vec3(1)) > 2.6;
		float hot = slot == 5 || slot == 8 ? 0.10 : uIsShop > 0.5 ? 0.26 : 0.42;
		vec3 core = mix(slotColor, vec3(dot(slotColor, vec3(0.34))) + 0.45, tube ? smoothstep(0.45, 1.0, facing) * hot : 0.08);
		float pop = uIsShop < 0.5 ? (1.0 + 0.20 * uSprint) * (slot == 5 || slot == 8 ? 1.12 : 1.0) : mix(1.0, 0.56, uCalm);
		lit = albedo * core * power * (tube ? 2.3 : slot == 6 ? 1.1 : 1.6) * uGlow * vTintA.a * pop + lit * 0.2;
	}
	// Clean directional grazing rim separates hazards and delivery stalls from the darker wet street.
	if (uIsShop < 0.5 && power <= 0.0) {
		float rimZone = pow(max(1.0 - facing, 0.0), 3.4) * smoothstep(-0.35, 0.55, n.z + 0.16);
		vec3 rimHue = isDanger ? mix(vec3(1.0, 0.42, 0.34), uKey, 0.42) : isDoor ? mix(vec3(0.42, 1.0, 0.78), uKey, 0.38) : mix(uKey, uSky, 0.42);
		float rimPower = (isDanger ? 0.68 : isDoor ? 0.46 : 0.32) * mix(0.22, 1.0, uCalm) * (0.45 + 0.55 * (1.0 - rough * 0.55));
		lit += rimHue * rimZone * rimPower;
	}
	if (uIsShop < 0.5 && uSprint > 0.001 && (slot == 5 || slot == 6 || slot == 8)) {
		lit += slotColor * pow(max(1.0 - facing, 0.0), 2.5) * 0.42 * uSprint;
	}
	if (vPart.x == 5.0) lit = advert(vOnPart, fract(phase + floor(vHouse * 4.0) * 0.25 + vHouse * 0.05), vTintA.rgb, vTintB.rgb) * mix(3.4, 1.55, uCalm) * uGlow;
	if (vPart.x == 9.0) lit = ticker(vOnPart, phase, vTintB.rgb, vTintA.rgb) * mix(1.0, 0.62, uCalm) * uGlow;
	if (uIsShop > 0.5) lit = calm(lit);
	lit = fogged(lit, vAt, power > 0.0 ? 0.72 : 1.0);
	if (uIsShop > 0.5) lit = dusk(lit);
	color = vec4(lit + uSlots[slot] * max(vTintB.a, 0.0), 1.0);
}`;

/** A picture of light over the street: bright where it turns away from us, in fine lines, with nothing solid in it. */
export const HOLO_FRAGMENT = `
in vec3 vAt; in vec3 vNormal; flat in vec4 vTintA; flat in vec4 vTintB; flat in float vHouse;
out vec4 color;
void main() {
	float facing = min(abs(dot(normalize(vNormal), normalize(uEye - vAt))), 1.0);
	float edge = pow(max(1.0 - facing, 0.0), 2.2);
	// Band-limit scanlines analytically by screen-space phase derivative to prevent moire and shimmer at any distance or angle.
	float phase = vAt.z * 58.0 - uTime * 5.0;
	float fw = max(fwidth(phase), 1e-4);
	float damp = exp(-0.28 * fw * fw) * fadeBetween(2.6, 0.85, fw);
	float lines = 0.78 + 0.24 * sin(phase) * damp;
	float sweep = vAt.z * 0.22 - uTime * 0.16 + vHouse;
	float sweepW = max(0.10, fwidth(sweep) * 1.6);
	float band = fadeBetween(sweepW, 0.0, abs(fract(sweep) - 0.5)) * (0.10 / sweepW);
	vec3 light = mix(vTintA.rgb, vTintB.rgb, smoothstep(4.5, 7.2, vAt.z));
	float far = fadeBetween(75.0, 40.0, vAt.y) * smoothstep(3.0, 9.0, vAt.y);
	color = vec4(light * (0.42 + 4.4 * edge + 1.4 * band) * lines * far * vTintA.a * (1.0 - uDusk), 1.0);
}`;

export const PUP_VERTEX = `
${PLACE}
in vec3 position; in vec4 normal; in vec2 uv; in uvec4 bones; in vec4 weights; in vec4 comb;


out vec3 vAt; out vec3 vNormal; out vec2 vUv; out float vHigh; out float vFur;
void main() {
	vec4 r0 = vec4(0), r1 = vec4(0), r2 = vec4(0);
	for (int i = 0; i < 4; i++) {
		int at = int(bones[i]) * 3;
		r0 += uBones[at] * weights[i]; r1 += uBones[at + 1] * weights[i]; r2 += uBones[at + 2] * weights[i];
	}
	vec4 p = vec4(position, 1.0);
	vAt = vec3(dot(r0, p), dot(r1, p), dot(r2, p));
	vNormal = normalize(vec3(dot(r0.xyz, normal.xyz), dot(r1.xyz, normal.xyz), dot(r2.xyz, normal.xyz)) + 1e-6);
	vHigh = 0.0;
	vFur = max(comb.w, 0.0) * 127.0 / 2000.0;
	if (uFurry > 0.5) {
		vHigh = (float(gl_InstanceID) + 1.0) / uShells;
		vec3 flow = vec3(dot(r0.xyz, comb.xyz), dot(r1.xyz, comb.xyz), dot(r2.xyz, comb.xyz));
		vec3 lie = normalize(vNormal + flow * (0.75 * vHigh) + uWind * vHigh * vHigh);
		vAt += lie * vFur * vHigh;
	}
	vUv = uv;
	gl_Position = place(vAt);
}`;

export const PUP_FRAGMENT = `
${LIGHT}${AROUND}${SHADOW}${HASH}
in vec3 vAt; in vec3 vNormal; in vec2 vUv; in float vHigh; in float vFur;
out vec4 color;
void main() {
	vec2 dx = dFdx(vUv), dy = dFdy(vUv);
	vec3 n = normalize(vNormal);
	vec3 toEye = normalize(uEye - vAt);
	float spread = normalSpread(n);
	float play = smoothstep(0.3, 1.0, uCalm);
	float cover = 1.0;
	float hair = 1.0;
	if (uFurry > 0.5) {
		if (vFur < 0.003) discard;
		// The shells use alpha-to-coverage. Blend fine tips into a soft coat as cells shrink below a pixel.
		vec2 cell = vUv * uStrands;
		vec2 id = floor(cell);
		float footprint = max(length(dx), length(dy)) * uStrands;
		float resolved = fadeBetween(1.9, 0.8, footprint);
		float tuft = (noise(cell * 0.31) - 0.5) * fadeBetween(2.4, 0.8, footprint);
		float grown = 0.4 + 0.6 * hash(id);
		float away = length(fract(cell) - 0.5 - (vec2(hash(id + 7.0), hash(id + 13.0)) - 0.5) * 0.36);
		float radius = 0.60 * (1.0 - 0.75 * vHigh / grown);
		float width = clamp(0.34 * footprint, 0.03, 0.40);
		float strand = fadeBetween(radius + width, radius - width, away) * fadeBetween(grown + 0.03, grown - 0.03, vHigh);
		cover = mix(fadeBetween(0.86, 0.08, vHigh - 0.32 * tuft) * 0.82, strand, resolved);
		if (cover < 0.02) discard;
		hair = mix(mix(0.54, 0.62, play), mix(1.04, 1.14, play), vHigh) * (1.0 + (hash(id + 3.0) - 0.5) * mix(0.36, 0.30, play) * resolved);
	}
	vec3 skin = textureGrad(uSkin, vUv, dx * 0.88, dy * 0.88).rgb;
	skin *= hair;
	vec3 surface = textureGrad(uSurface, vUv, dx, dy).rgb;
	vec3 relief = textureGrad(uRelief, vUv, dx, dy).rgb;
	float glow = relief.b;
	if (uFurry < 0.5) {
		vec3 px = dFdx(vAt), py = dFdy(vAt);
		vec2 ux = dx, uy = dy;
		vec3 a = cross(py, n), b = cross(n, px);
		vec3 t = a * ux.x + b * uy.x, s = a * ux.y + b * uy.y;
		float size = inversesqrt(max(dot(t, t), dot(s, s)) + 1e-20);
		vec2 tilt = (relief.xy * 2.0 - 1.0) * fadeBetween(0.035, 0.008, max(length(px), length(py)));
		spread += normalSpread(vec3(relief.xy, 0.0));
		n = normalize(mat3(t * size, s * size, n) * vec3(tilt * 1.1, sqrt(max(1.0 - dot(tilt, tilt), 0.05))));
	}
	float ao = surface.r, rough = min(1.0, sqrt(surface.g * surface.g + spread)), metal = surface.b;
	vec3 here = streetLight(vAt.xy, 4.0);
	vec3 left = streetLight(vec2(-4.6, vAt.y + n.y * 2.0), 3.0), right = streetLight(vec2(4.6, vAt.y + n.y * 2.0), 3.0);
	float l = clamp(0.35 - n.x * 0.75, 0.0, 1.0), r = clamp(0.35 + n.x * 0.75, 0.0, 1.0);
	vec3 light = (left * l * l + right * r * r) * 0.95 + here * clamp(0.45 - 0.55 * n.z, 0.0, 1.0) * 0.5;
	light += uAmbient * (1.35 + 0.65 * n.z) * mix(0.95, 1.0, play);
	light += lampLight(vAt, n) * 0.35;
	light *= mix(0.35, 1.0, ao);
	float wrap = uFurry > 0.5 || vFur > 0.003 ? mix(0.24, 0.35, play) : 0.12;
	float key = max((dot(n, uKeyFrom) + wrap) / (1.0 + wrap), 0.0) * shadowAt(vAt + n * 0.03);
	light += uKey * key * mix(0.55, 1.0, ao) * mix(0.95, 1.0, play);
	vec3 lit = skin * light * (1.0 - 0.75 * metal);
	float facing = clamp(dot(n, toEye), 0.0, 1.0);
	vec3 edge = mix(vec3(0.04), skin, metal);
	edge += (1.0 - edge) * pow(max(1.0 - facing, 0.0), 5.0) * (1.0 - rough);
	lit += around(reflect(-toEye, n)) * edge * (1.0 - rough) * mix(0.95, 1.25, play) * mix(0.5, 1.0, ao);
	vec3 half_ = normalize(toEye + uKeyFrom);
	float tight = exp2(10.0 * (1.0 - rough) + 1.0);
	lit += uKey * pow(max(dot(n, half_), 0.0), tight) * (tight + 8.0) * 0.012 * (1.0 - rough * 0.7) * key * mix(0.72, 1.0, play);
	// Crisp directional rim separates Wonton from the dark street without blooming into a halo.
	float rim = pow(max(1.0 - facing, 0.0), 3.4) * smoothstep(-0.38, 0.52, n.z + 0.18);
	lit += (uRim * mix(0.36, 0.48, play) + (left * r + right * l) * 0.22) * rim * (uFurry > 0.5 ? skin * 1.15 + 0.08 : skin * 0.72 + 0.10) * mix(0.4, 1.0, ao);
	if (play < 0.5) lit = lit / (1.0 + 0.20 * max(lit - 0.76, vec3(0.0)));
	lit += skin * glow * 2.6;
	float flash = abs(uFlash);
	if (flash > 0.001) {
		vec3 hit = uFlash < 0.0 ? vec3(0.7, 1.55, 2.3) : vec3(2.4, 0.28, 0.34);
		lit = mix(lit, lit * mix(vec3(1.0), hit, 0.32), flash * 0.55) + hit * (0.05 + 0.85 * rim) * flash;
	}
	color = vec4(fogged(lit, vAt, 1.0), cover);
}`;

export const DARK_FRAGMENT = 'void main() {}';

export const POOL_VERTEX = `
in vec4 row0; in vec4 tintA; in vec4 tintB;

out vec2 vUv; flat out vec4 vTintA; flat out vec4 vTintB;
void main() {
	vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1);
	vec2 at = row0.xy + (corner * 2.0 - 1.0) * row0.zw;
	vUv = corner; vTintA = tintA; vTintB = tintB;
	gl_Position = vec4(at.x / 6.5, (at.y + 10.0) / 70.0 - 1.0, 0, 1);
}`;

export const POOL_FRAGMENT = `
in vec2 vUv; flat in vec4 vTintA; flat in vec4 vTintB;
out vec4 color;
void main() {
	if (uRound > 0.5) {
		float r = length(vUv * 2.0 - 1.0);
		float fall = max(1.0 - r, 0.0);
		color = vec4(vTintA.rgb * fall * fall * vTintA.a, 1.0);
	} else {
		vec3 pool = texture(uPool, vUv).rgb; pool *= pool * 3.0;
		color = vec4((pool.r * vTintA.rgb * vTintA.a + pool.g * vTintB.rgb + pool.b * uWarm) * 2.2, 1.0);
	}
}`;

export const ROAD_VERTEX = `
${PLACE}
in vec3 position; in vec4 normal;
out vec3 vAt; out vec3 vNormal; out vec4 vClip;
void main() {
	vAt = position; vNormal = normal.xyz;
	gl_Position = vClip = place(position);
}`;

export const ROAD_FRAGMENT = `
${LIGHT}${SHADOW}${HASH}
in vec3 vAt; in vec3 vNormal; in vec4 vClip;
out vec4 color;
float band(float x, float at, float half_, float soft) { return fadeBetween(half_ + soft, half_, abs(x - at)); }
/** How the water on the road leans: the waves of WATER_FRAGMENT. */
vec2 waves(vec2 at) {
	vec2 uv = vec2(at.x / 8.4 + 0.5, (at.y + uWave.x) / 25.6), e = vec2(1.0 / 128.0, 1.0 / 384.0);
	return vec2(texture(uWater, uv + vec2(e.x, 0)).r - texture(uWater, uv - vec2(e.x, 0)).r, texture(uWater, uv + vec2(0, e.y)).r - texture(uWater, uv - vec2(0, e.y)).r);
}
void main() {
	float y = vAt.y + uDistance;
	float x = vAt.x, ax = abs(x);
	bool walk = ax > 3.84;
	float soft = fwidth(x) * 0.8 + 0.004, softY = fwidth(y) + 0.01;
	float distFade = fadeBetween(46.0, 11.0, vClip.w);
	float grain = fadeBetween(0.145, 0.032, softY);
	float detailAA = fadeBetween(0.085, 0.016, soft) * distFade * grain;
	vec2 at = vec2(x, y) / 8.0;
	vec4 relief = texture(uRoadRelief, at);
	float puddle = clamp(max(textureLod(uRoadRelief, at, 4.5).z, textureLod(uRoadRelief, at * 0.37 + 0.31, 4.0).z * 0.85), 0.0, 1.0);
	puddle = smoothstep(0.12, 0.88, puddle + (noise(vec2(x, y) * 7.0) - 0.5) * 0.18);
	float play = smoothstep(0.3, 1.0, uCalm);
	vec3 albedo = texture(uRoadColor, at, -0.16 * grain).rgb * mix(0.62, walk ? 0.48 : 0.46, play);
	vec2 slope = (relief.xy * 2.0 - 1.0) * mix(0.32, 1.0, grain);
	vec3 glow = vec3(0);
	if (walk) {
		// Staggered sidewalk slabs with subtle per-tile height tilt, damp pooling and dark mortar joints.
		vec2 slab = vec2(ax - 3.96, y) / vec2(0.56, 0.72);
		slab.x += mod(floor(slab.y), 2.0) * 0.5;
		vec2 sid = floor(slab), f = fract(slab), g = min(f, 1.0 - f) * vec2(0.56, 0.72);
		float joint = smoothstep(0.004, 0.02 + soft, min(g.x, g.y));
		float tileTone = hash(sid);
		albedo = mix(albedo * 0.34, albedo * (1.20 + 0.52 * tileTone) * vec3(1.02, 0.96, 1.06), joint);
		vec2 slabTilt = (vec2(hash(sid + 11.0), hash(sid + 23.0)) - 0.5) * 0.16 * distFade;
		float edgeBevel = fadeBetween(0.06, 0.005, min(g.x, g.y)) * detailAA;
		slope = slope * 0.58 + slabTilt + (f - 0.5) * 0.14 * edgeBevel;
		float walkPool = smoothstep(0.42, 0.82, puddle + (tileTone - 0.5) * 0.25);
		puddle = mix(puddle * 0.52, 0.82, walkPool * 0.65) * joint;
		// Muted tactile guide strip running parallel to the curb with raised longitudinal ribs.
		float guideMask = band(ax, 4.29, 0.145, soft);
		if (guideMask > 0.001) {
			float guideJoint = smoothstep(0.004, 0.018 + softY, abs(fract(y / 0.32) - 0.5) * 0.32);
			float ribPhase = (ax - 4.145) / 0.0725;
			float rib = fadeBetween(0.32 + soft * 6.0, 0.16, abs(fract(ribPhase) - 0.5)) * detailAA;
			vec3 guideCol = vec3(0.40, 0.38, 0.33) * (0.86 + 0.22 * rib) * (0.62 + 0.38 * guideJoint);
			albedo = mix(albedo, guideCol, guideMask);
			slope.x += sin(ribPhase * 6.28318) * 0.24 * guideMask * detailAA;
			puddle = mix(puddle, puddle * 0.45, guideMask);
		}
		// Sidewalk utility manhole cover spaced along the outer walk, staggered left vs right.
		float sideShift = x < 0.0 ? 0.0 : 10.5;
		vec2 wLid = vec2(ax - 5.15, mod(y + sideShift, 21.0) - 10.5);
		float wd = length(wLid);
		if (wd < 0.38) {
			float lidMask = fadeBetween(0.38, 0.36 - soft, wd);
			float ring = smoothstep(0.0, 0.025 + soft, abs(wd - 0.32));
			float tread = sin(wLid.x * 54.0) * sin(wLid.y * 54.0) * detailAA;
			vec3 iron = vec3(0.18, 0.19, 0.23) * (0.82 + 0.26 * smoothstep(-0.2, 0.35, tread)) * (0.55 + 0.45 * ring);
			albedo = mix(albedo, iron, lidMask);
			puddle = mix(puddle, 0.42, lidMask);
			slope = mix(slope, vec2(cos(wLid.x * 54.0), cos(wLid.y * 54.0)) * 0.10 * detailAA, lidMask);
		}
		// Scattered damp fallen leaves tucked on the sidewalk, kept muted so they never compete with gameplay colours.
		if (ax > 4.04 && detailAA > 0.02) {
			vec2 lCell = vec2(ax, y) / 0.72;
			vec2 lId = floor(lCell);
			float lh = hash(lId + 41.0);
			if (lh > 0.72) {
				vec2 lp = (fract(lCell) - 0.5 - (vec2(hash(lId + 7.0), hash(lId + 19.0)) - 0.5) * 0.65) * 0.72;
				float ang = lh * 19.0;
				vec2 rl = mat2(cos(ang), -sin(ang), sin(ang), cos(ang)) * lp;
				float leaf = fadeBetween(0.042 + soft, 0.024, length(vec2(rl.x, rl.y * 2.1))) * detailAA;
				vec3 leafCol = mix(vec3(0.24, 0.20, 0.12), vec3(0.32, 0.21, 0.11), fract(lh * 13.7));
				albedo = mix(albedo, leafCol, leaf * 0.85);
				puddle *= 1.0 - leaf * 0.45;
			}
		}
		// Weathered granite curbstone with block joints, chipped lip and damp rainwater grime.
		if (ax < 4.02) {
			float curbJoint = smoothstep(0.0, 0.026 + softY, abs(fract(y / 1.25) - 0.5) * 1.25);
			float wear = noise(vec2(y * 7.0, ax * 28.0));
			float grimeBand = fadeBetween(3.96, 3.84, ax) * 0.26 + smoothstep(3.95, 4.02, ax) * 0.18;
			albedo = vec3(0.35, 0.33, 0.40) * (0.76 + 0.38 * wear) * (0.52 + 0.48 * curbJoint) * (1.0 - grimeBand);
			slope += vec2((wear - 0.5) * 0.24, (1.0 - curbJoint) * 0.18) * distFade;
			puddle = 0.16 + grimeBand * 0.7;
		}
	} else {
		// Faint twin tire tracks down each of the three driving lanes without darkening the road.
		float laneOff = abs(x - clamp(floor(x / 2.3 + 0.5), -1.0, 1.0) * 2.3);
		float tracks = fadeBetween(0.27, 0.05, abs(laneOff - 0.44));
		albedo *= 1.0 - 0.065 * tracks;
		puddle = clamp(puddle + 0.11 * tracks, 0.0, 1.0);
		// Sparse, low-contrast asphalt repair patches with slightly glossier tar seams.
		float pIdx = floor(y / 23.0);
		float ph = hash(vec2(pIdx, 9.0));
		if (ph > 0.48) {
			float px = (hash(vec2(pIdx, 17.0)) - 0.5) * 4.4;
			vec2 pd = abs(vec2(x - px, mod(y, 23.0) - 11.5)) - vec2(0.55 + 0.35 * ph, 1.05 + 0.7 * fract(ph * 7.0));
			float patchD = max(pd.x, pd.y);
			float inPatch = fadeBetween(0.04 + soft, -0.02, patchD);
			float tarSeam = fadeBetween(0.05 + soft, 0.01, abs(patchD)) * distFade;
			albedo *= 1.0 - inPatch * 0.11 - tarSeam * 0.16;
			puddle = max(puddle, tarSeam * 0.58);
		}
		// Road markings and lane studs stay sharp without overpowering boxes or hazards.
		if (uSprint > 0.001) albedo *= mix(vec3(1.0), vec3(0.76, 0.84, 1.06), uSprint);
		float worn = 0.55 + 0.45 * smoothstep(0.35, 0.6, noise(vec2(x * 9.0, y * 4.0)) * 0.6 + relief.x * 0.5);
		float dash = band(ax, 1.15, 0.055, soft) * smoothstep(0.0, softY, 1.55 - abs(mod(y, 6.0) - 3.0));
		float rim = band(ax, 3.55, 0.04, soft);
		albedo = mix(albedo, vec3(mix(0.85, 0.62, play)), (dash + rim * 0.7) * worn);
		glow += mix(uLine, vec3(0.76, 0.84, 1.0), uSprint * 0.72) * dash * worn * mix(0.62, 0.36, play);
		float stud = band(ax, 1.15, 0.05, soft) * fadeBetween(softY, 0.0, abs(mod(y + 1.0, 6.0) - 3.0 - 2.55) - 0.10);
		// Gentle forward-flowing light wave along the lane studs to reinforce forward speed (< 1.1 Hz).
		float studFlow = 0.88 + 0.18 * (0.5 + 0.5 * sin(y * 0.42 - uTime * 6.2));
		glow += (x < 0.0 ? uEdgeA : uEdgeB) * stud * mix(0.9, 0.65, play) * studFlow;
		puddle *= 1.0 - 0.5 * dash;
		// Wet curb gutter strip and recessed iron storm-drain grates outside the edge line.
		float gutter = smoothstep(3.52, 3.83, ax);
		albedo *= 1.0 - gutter * 0.20;
		puddle = max(puddle, gutter * 0.74);
		if (ax > 3.57) {
			float drainY = mod(y + (x < 0.0 ? 3.5 : 10.5), 14.0) - 7.0;
			vec2 gd = abs(vec2(ax - 3.71, drainY)) - vec2(0.11, 0.30);
			float inDrain = fadeBetween(0.015 + soft, -0.005, max(gd.x, gd.y));
			if (inDrain > 0.001) {
				float bars = smoothstep(-0.1, 0.25, sin(drainY * 62.0)) * detailAA;
				float frame = fadeBetween(0.025, 0.005, abs(max(gd.x, gd.y)));
				vec3 grateCol = mix(vec3(0.05, 0.05, 0.07), vec3(0.24, 0.25, 0.30), max(bars, frame));
				albedo = mix(albedo, grateCol, inDrain);
				puddle = mix(puddle, 0.22, inDrain);
				slope.y += cos(drainY * 62.0) * 0.22 * inDrain * detailAA;
			}
		}
		// Existing road utility cover, with distance-faded tread to stay clean on mobile.
		vec2 lid = vec2(x - 2.3 * floor(hash(vec2(floor(y / 27.0), 3.0)) * 3.0 - 1.0), mod(y, 27.0) - 13.0);
		float d = length(lid);
		if (d < 0.42) {
			float groove = sin(lid.x * 60.0) * sin(lid.y * 60.0) * detailAA;
			albedo = vec3(0.16, 0.15, 0.2) * (0.8 + 0.5 * smoothstep(-0.2, 0.3, groove)) * smoothstep(0.0, 0.03, abs(d - 0.36));
			puddle = 0.35; slope = vec2(cos(lid.x * 60.0), cos(lid.y * 60.0)) * 0.12 * detailAA;
		}
	}
	// Rain and the board move the water. It lies deepest in the puddles.
	vec2 wave = vec2(0);
	if (!walk) wave = waves(vAt.xy) * fadeBetween(18.0, 10.0, vAt.y) * (0.3 + 0.7 * smoothstep(0.2, 0.7, puddle)) * mix(0.35, 1.0, smoothstep(0.3, 1.0, uCalm));
	slope += wave * 1.2;
	vec3 n = normalize(vNormal + (vNormal.z > 0.5 ? vec3(-slope * mix(0.9, 0.25, puddle), 0.0) : vec3(0)));
	vec3 toEye = normalize(uEye - vAt);
	float shadow = shadowAt(vAt);
	vec3 street = calm(streetLight(vAt.xy, 0.0));
	float dry = 1.0 - 0.45 * puddle;
	vec3 light = street * mix(1.20, 0.92, play) + uAmbient * mix(1.05, 1.35, play) + uKey * max(dot(n, uKeyFrom), 0.0) * 0.48 * shadow;
	if (!walk && uSprint > 0.001) light *= mix(vec3(1.0), vec3(0.80, 0.88, 1.06), uSprint);
	light *= mix(0.55, 1.0, shadow);
	light += lampLight(vAt, n);
	vec3 lit = albedo * light * dry;
	vec2 screen = vClip.xy / vClip.w * 0.5 + 0.5;
	float near = 1.0 / (1.0 + vClip.w * 0.09);
	// Slow shimmer on wet pavement neon reflections (< 1 Hz).
	vec2 wobble = vec2(sin(y * 1.3 - uTime * 2.1 + x * 0.9), cos(y * 0.9 - uTime * 1.6)) * (0.0055 * near * puddle * step(0.0, uMirror));
	vec2 shake_ = slope * vec2(0.10, 0.16) * near * mix(1.0, 0.35, puddle) + wobble + wave * vec2(0.20, 0.32) * near;
	float blur = 2.0 * normalSpread(n) + mix(3.1, 0.5, smoothstep(0.1, 0.75, puddle)) + (walk ? 0.6 : 0.0) + min(length(wave) * 5.0, 1.6);
	vec3 seen = vec3(0);
	for (int i = 0; i < 4; i++) {
		float t = (float(i) - 1.5) * 0.035 * (blur / 3.1);
		seen += textureLod(uReflection, screen + shake_ + vec2(0.0, t), blur).rgb;
	}
	seen *= 0.25;
	vec3 seenGrey = vec3(dot(seen, vec3(0.3, 0.5, 0.2)));
	seen = mix(seen, mix(seenGrey, seen, 0.95), play);
	float facing = clamp(dot(n, toEye), 0.0, 1.0);
	float mirror = mix(0.24, 0.66, puddle) * (0.30 + 0.70 * pow(max(1.0 - facing, 0.0), 2.2));
	mirror *= mix(1.0, 0.22, play);
	if (!walk && uSprint > 0.001) mirror *= 1.0 - 0.16 * uSprint;
	if (walk) mirror *= 0.65;
	if (vNormal.z < 0.5) mirror = 0.0;
	vec3 reflTint = !walk ? mix(vec3(0.84, 0.87, 1.02), vec3(0.56, 0.66, 0.94), uSprint) : vec3(0.86, 0.88, 1.00);
	lit = mix(lit, seen * reflTint, mirror) + seen * reflTint * mirror * mix(0.22, 0.06, play);
	if (vNormal.z < 0.5) {
		vec3 tube = x < 0.0 ? uEdgeA : uEdgeB;
		// Subtle forward-flowing chase along the curb neon tube (< 1.1 Hz).
		float curbFlow = 0.88 + 0.20 * (0.5 + 0.5 * sin(y * 0.48 - uTime * 6.8));
		lit += mix(tube, vec3(1), 0.25) * fadeBetween(0.052, 0.03, abs(vAt.z - 0.088)) * mix(2.6, 1.65, play) * curbFlow;
	}
	// The road is the largest thing in the picture: a little light of the district, so that it is never a black hole.
	lit += glow + mix(mix(uMiddle, uLow, 0.4) * 0.85, uAmbient * vec3(1.1, 0.5, 1.7) * 1.2, uSprint) * uLit * 0.45;
	// The three lanes keep their light; in the final sprint keep mid-ground asphalt cooler than the sunrise sky.
	lit = fogged(lit, vAt, !walk ? mix(1.0, 0.62, uSprint) : 1.0);
	if (!walk && uSprint > 0.001) lit *= mix(vec3(1.0), vec3(0.72, 0.80, 1.04), uSprint * fadeBetween(56.0, 22.0, vClip.w));
	color = vec4(mix(lit, dusk(lit), smoothstep(3.3, 4.4, abs(x))), 1.0);
}`;

export const FULL_VERTEX = `
out vec2 vUv;
void main() { vUv = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(vUv * 2.0 - 1.0, 0.9999999, 1); }`;

export const SKY_FRAGMENT = `
${HASH}
in vec2 vUv; out vec4 color;
float strata(vec2 p) {
	return noise(p) * 0.56 + noise(p * 2.03 + 17.1) * 0.28 + noise(p * 4.11 + 51.8) * 0.14;
}
// Impact bowls catch crisp light on the sunlit rim opposite the shadowed inner slope.
float crater(vec2 delta, float radius) {
	vec2 p = delta / radius;
	float r = length(p);
	float sun = clamp(dot(p, vec2(0.52, 0.83)), -1.0, 1.0);
	float rim = 1.0 - smoothstep(0.0, 0.22, abs(r - 1.0));
	float bowl = 1.0 - smoothstep(0.68, 1.0, r);
	return rim * (0.15 + sun * 0.19) - bowl * (0.11 + sun * 0.30);
}
vec3 lunar(vec2 p, float r) {
	float z = sqrt(max(0.0, 1.0 - r * r));
	vec2 rock = p * (1.0 + 0.32 * (1.0 - z));
	float fine = 0.54 * noise(rock * 13.0 + 7.9) + 0.30 * noise(rock * 34.0) + 0.16 * noise(rock * 68.0 + 19.3);
	float basin = strata(rock * 3.7 + 2.3) + 0.26 * (fine - 0.5);
	float sea = smoothstep(0.47, 0.65, basin);
	float relief = crater(p - vec2(0.31, 0.37), 0.105) + crater(p - vec2(0.46, 0.45), 0.048);
	relief += crater(p - vec2(-0.49, 0.28), 0.078) + crater(p - vec2(-0.23, 0.71), 0.065);
	relief += crater(p - vec2(0.18, -0.27), 0.13) + crater(p - vec2(-0.59, 0.18), 0.038);
	float albedo = 0.92 - 0.39 * sea + 0.36 * (fine - 0.5) + relief;
	vec3 stone = mix(vec3(1.0, 0.87, 0.79), uKey, 0.32);
	return stone * albedo * (0.50 + 0.55 * z + 0.12 * p.y) + uHaze * 0.13;
}
// Work in angles so a distant roof stays put when the camera rolls.
vec4 skyline(vec2 a, float k, float pixel) {
	float pitch = 0.029 + 0.015 * k;
	float u = a.x / pitch + 0.37 * k + 0.21;
	float id = floor(u);
	vec2 key = vec2(id, 7.0 + 11.0 * k);
	float lot = hash(key), style = hash(key + 3.0);
	float h = 0.088 + 0.084 * lot - 0.028 * k;
	float x = fract(u) - 0.5, w = 0.30 + 0.16 * style;
	float f = abs(x) / w;
	float roof = h;
	if (style < 0.23) roof += pitch * (0.40 * step(f, 0.72) + 0.24 * step(f, 0.39));
	else if (style < 0.43) roof += pitch * 0.43 * sqrt(max(0.0, 1.0 - f * f));
	else if (style < 0.66) roof += pitch * (0.55 * step(0.23, f) + 0.16 * step(0.25, x));
	else roof += pitch * max(0.0, min(0.31, 0.65 - abs(x + 0.06) * 1.95));
	float pxX = pixel / pitch;
	float body = (1.0 - smoothstep(w - pxX * 0.75, w + pxX * 0.75, abs(x))) * (1.0 - smoothstep(roof - pixel * 0.75, roof + pixel * 0.75, a.y));
	float mastHalf = max(0.00085, pixel * 0.55);
	float mast = step(0.72, style) * (1.0 - smoothstep(mastHalf - pixel * 0.5, mastHalf + pixel * 0.5, abs(x + 0.06) * pitch)) * (1.0 - smoothstep(h + pitch * 0.79 - pixel * 0.75, h + pitch * 0.79 + pixel * 0.75, a.y));
	// Split each rooftop at a sharp vertical corner. Distant floors merge into the haze.
	float cornerW = max(pxX * 1.1, 0.004);
	float side = smoothstep(-cornerW, cornerW, x - 0.26 * (lot - 0.5));
	float depth = 1.0 - smoothstep(0.025, 0.18, a.y);
	float face = mix(0.56, 1.24, side) * (0.91 + 0.18 * lot);
	float cap = step(0.68, style) * (1.0 - smoothstep(0.083 - pxX * 0.75, 0.083 + pxX * 0.75, abs(x + 0.10))) * (1.0 - smoothstep(h + pitch * 0.44 - pixel * 0.75, h + pitch * 0.44 + pixel * 0.75, a.y));
	float mask = max(body, max(cap, mast));
	float light = 0.0;
	float deck = 0.0;
	if (k > 0.5 && body > 0.01 && a.y < h - 0.0015) {
		vec2 grid = vec2((x + 0.5) * (5.0 + floor(style * 3.0)), a.y * (166.0 - 36.0 * k));
		vec2 footprint = pixel * vec2(8.0 / pitch, 166.0 - 36.0 * k);
		vec2 cell = floor(grid);
		vec2 center = abs(fract(grid) - 0.5);
		float flatLight = hash(vec2(floor(cell.x * 0.5), cell.y) + key * 23.0);
		float lit = smoothstep(0.53, 0.73, flatLight);
		vec2 size = vec2(0.24 + 0.12 * style, 0.26);
		vec2 panes = 1.0 - smoothstep(size - footprint * 0.42, size + footprint * 0.42, center);
		float resolve = 1.0 - smoothstep(0.38, 0.78, max(footprint.x, footprint.y));
		light = lit * panes.x * panes.y * resolve;
		deck = smoothstep(0.29, 0.46, center.y) * resolve;
	}
	vec3 wall = mix(uHaze, uMiddle, 0.20 + 0.28 * k) * (1.04 - 0.30 * k) * face;
	wall *= 1.0 - 0.18 * deck;
	float crest = (1.0 - smoothstep(0.0, pixel * 2.1, abs(a.y - roof))) * body;
	wall += uLow * (0.16 + depth * 0.25) + uKey * ((0.082 - 0.032 * k) + crest * (0.095 - 0.025 * k));
	wall += mix(uKey, uSignB, lot * 0.62) * light * (0.22 + 0.17 * k);
	float beacon = mast * step(h + pitch * 0.75, a.y) * smoothstep(0.64, 1.0, sin(uTime * 2.3 + id));
	return vec4(wall + vec3(0.39, 0.055, 0.04) * beacon, mask);
}
// A pair of skyways crosses behind the roofline. The headlamps travel in pairs.
vec3 traffic(vec3 sky, vec2 a, float lane, float speed, float scale) {
	float fleet = (a.x - uTime * speed) / (0.22 * scale);
	float id = floor(fleet);
	float size = scale * (0.74 + 0.44 * hash(vec2(id, lane)));
	vec2 p = vec2((fract(fleet) - 0.5) * 0.22 * scale, a.y - lane) / size;
	if (abs(p.y) > 0.011 || abs(p.x) > 0.042) return sky;
	p.x *= speed > 0.0 ? 1.0 : -1.0;
	float body = max(step(abs(p.x), 0.014) * step(abs(p.y), 0.0025), step(abs(p.x + 0.002), 0.008) * step(abs(p.y - 0.002), 0.0027));
	float front = length(vec2((abs(p.x - 0.011) - 0.002) * 0.74, p.y));
	float back = length(vec2((p.x + 0.015) * 0.34, p.y + 0.001));
	vec3 lights = uKey * (1.0 - smoothstep(0.0007, 0.0038, front)) + vec3(0.54, 0.20, 0.55) * (1.0 - smoothstep(0.0, 0.005, back));
	float trail = (1.0 - smoothstep(0.0, 0.0024, abs(p.y + 0.001))) * smoothstep(-0.041, -0.015, p.x) * step(p.x, -0.015);
	lights += mix(uSignB, uKey, 0.4) * trail * 0.30;
	return mix(sky, uMiddle * 0.55, body * 0.68) + lights * min(0.72, size * 0.58) * (0.44 + 0.56 * smoothstep(0.0, 0.052, abs(a.x)));
}
// Once per circuit the last train crosses the viaduct.
vec3 rail(vec3 sky, vec2 a, float pixel) {
	float y = a.y - 0.093;
	if (y < -0.04 || y > 0.024) return sky;
	float post = abs(fract(a.x * 7.0 + 0.5) - 0.5);
	float beam = 1.0 - smoothstep(0.0019 - pixel * 0.6, 0.0019 + pixel * 0.6, abs(y));
	float track = max(beam, step(y, 0.0) * step(0.481, post + max(y + 0.014, 0.0) * 2.0));
	sky = mix(sky, uMiddle * 0.56, track * smoothstep(-0.04, -0.018, y) * 0.65);
	// The light beneath the train follows its carriages.
	float x = a.x - (mod(uTime + 2.0, 17.0) - 6.5) * 0.050;
	sky += uKey * 0.10 * (1.0 - smoothstep(0.10, 0.13, abs(x))) * (1.0 - smoothstep(0.0, 0.005, abs(y)));
	vec2 end = vec2(max(0.0, abs(x) - 0.121), y - 0.010);
	if (dot(end, end) < 0.000070 && abs(fract(x / 0.081 + 0.5) - 0.5) < 0.49) {
		float pane = step(abs(y - 0.011), 0.0031) * step(0.28, fract(x * 37.0));
		vec3 car = uMiddle * 0.44 + uSignB * 0.13 * step(abs(y - 0.005), 0.0012);
		sky = mix(sky, car + uKey * pane * 0.36, 0.83);
	}
	return sky;
}
void main() {
	vec4 p = uUnview * vec4(vUv * 2.0 - 1.0, 1.0, 1.0);
	vec3 d = normalize(p.xyz / p.w);
	d.z *= uMirror;
	d.z -= uBend.y * 90.0;
	float up = d.z;
	color = vec4(mix(uLow, uMiddle, smoothstep(-0.02, 0.24, up)), 1);
	color.rgb = mix(color.rgb, uTop, smoothstep(0.16, 0.62, up));
	vec2 a = vec2(atan(d.x, d.y) - uBend.x * 90.0, up);
	float footprint = max(0.0001, max(fwidth(a.x), fwidth(a.y)));
	vec2 s = a * 90.0; vec2 id = floor(s);
	float starR = clamp(footprint * 115.0, 0.048, 0.105);
	float star = (1.0 - smoothstep(0.0, starR, length(fract(s) - 0.5 - (vec2(hash(id), hash(id + 9.0)) - 0.5) * 0.7))) * step(0.93, hash(id + 4.0));
	color.rgb += star * (0.4 + 0.6 * sin(uTime * 2.0 + hash(id) * 40.0)) * smoothstep(0.1, 0.4, up) * 0.9;
	vec3 side = normalize(cross(uMoon, vec3(0, 0, 1))), over = cross(side, uMoon);
	vec2 m = vec2(dot(d, side), dot(d, over)) / uMoonSize * step(0.0, dot(d, uMoon));
	if (dot(d, uMoon) < 0.0) m = vec2(9.0);
	float r = length(m);
	float pixel = max(fwidth(r), 0.0014);
	vec3 halo = mix(uKey, uHaze, 0.39);
	color.rgb += halo * (0.24 * exp(-max(r - 1.0, 0.0) * 2.9) + 0.095 * exp(-abs(r - 1.0) * 20.0));
	if (r < 1.0 + pixel) color.rgb = mix(lunar(m, r), color.rgb, smoothstep(1.0 - pixel, 1.0 + pixel, r));

	// High cirrus trails over a slower bank. The undersides pick up the local shop lights.
	vec2 wind = vec2(a.x * 4.6 + uTime * 0.009, up * 14.5) + vec2(4.6, 2.4);
	float bank = strata(wind);
	vec2 high = vec2(a.x * 6.0 - uTime * 0.018, up * 29.0 + a.x * 1.9);
	float silk = noise(high) * 0.72 + noise(wind * 2.8) * 0.28;
	float depth = smoothstep(0.39, 0.72, bank + 0.09 * silk);
	float veil = smoothstep(0.04, 0.15, up) * (1.0 - smoothstep(0.5, 0.86, up));
	float rim = smoothstep(0.36, 0.49, bank) * (1.0 - smoothstep(0.49, 0.62, bank));
	float moonlight = exp(-abs(r - 1.0) * 2.1);
	vec3 glow = mix(uLow, uHaze, 0.42);
	vec3 vapor = mix(glow * 0.89, uMiddle * 0.45, depth * 0.77 + 0.20 * smoothstep(0.2, 0.5, up));
	vapor += halo * rim * (0.052 + 0.36 * moonlight);
	float thin = smoothstep(0.42, 0.78, silk);
	color.rgb = mix(color.rgb, glow + halo * 0.33, veil * thin * 0.26);
	color.rgb = mix(color.rgb, vapor, veil * depth * (0.24 + 0.53 * smoothstep(0.82, 1.15, r)));
	// Searchlights fan out from two roofs, behind the nearer buildings.
	vec2 beam = vec2(abs(a.x) - 0.16, up - 0.082);
	float offset = abs(beam.x - beam.y * sin(uTime * 0.24 + sign(a.x)) * 0.45);
	float shaft = 1.0 - smoothstep(0.0, 0.003 + max(beam.y, 0.0) * 0.13, offset);
	color.rgb += mix(uKey, uSignB, 0.5) * shaft * 0.12 * smoothstep(0.08, 0.14, up) * (1.0 - smoothstep(0.15, 0.48, up));
	color.rgb += halo * shaft * veil * depth * 0.15;
	if (up < 0.21) {
		for (int i = 0; i < 3; i++) {
			float k = float(i);
			vec4 t = skyline(a, k, footprint);
			color.rgb = mix(color.rgb, t.rgb, t.a);
		}
		// The blue-green harbour has a cable bridge between the wharves.
		float port = smoothstep(0.04, 0.16, uHaze.g - uHaze.r) * (1.0 - smoothstep(0.30, 0.52, uHaze.b));
		float span = abs(fract(a.x / 0.21 + 0.5) - 0.5);
		float pier = abs(span - 0.31);
		float cable = 0.101 + 0.060 * pow(min(1.0, span / 0.31), 2.0);
		float pierAA = max(footprint / 0.21, 0.0012);
		float cableHalf = max(0.0011, footprint * 0.65);
		float bridge = (1.0 - smoothstep(0.012 - pierAA, 0.012 + pierAA, pier)) * (1.0 - smoothstep(0.169 - footprint, 0.169 + footprint, up));
		bridge = max(bridge, step(span, 0.31) * (1.0 - smoothstep(cableHalf - footprint * 0.5, cableHalf + footprint * 0.5, abs(up - cable))));
		float hanger = step(0.90, fract(span * 35.0)) * step(span, 0.31) * step(up, cable) * step(0.094, up);
		color.rgb = mix(color.rgb, uMiddle * 0.65, max(bridge, hanger * 0.62) * port * 0.88);
	}
	if (abs(up - 0.158) < 0.01) color.rgb = traffic(color.rgb, a, 0.158, -0.041, 0.52);
	if (abs(up - 0.128) < 0.012) color.rgb = traffic(color.rgb, a, 0.128, 0.064, 0.82);
	if (abs(up - 0.201) < 0.026) {
		vec2 flyby = vec2(a.x + (mod(uTime + 4.0, 13.0) - 6.5) * 0.32, up);
		if (abs(flyby.x) < 0.07) color.rgb = traffic(color.rgb, flyby + vec2(0.165, 0.0), 0.201, 0.0, 1.5);
	}
	color.rgb = rail(color.rgb, a, footprint);
	vec3 finalSky = dusk(mix(color.rgb, uHaze * 1.24, 1.0 - smoothstep(-0.01, 0.086, up)));
	// Static triangular-PDF perceptual dither prevents 8-bit dark-sky gradient banding without temporal shimmer.
	float tri = hash(gl_FragCoord.xy) + hash(gl_FragCoord.xy + vec2(19.7, 37.3)) - 1.0;
	color.rgb = max(vec3(0.0), finalSky + tri * max(vec3(0.00045), sqrt(max(finalSky, vec3(0.0))) * 0.0042));
}`;

export const TOWER_VERTEX = `
${PLACE}
in vec4 row0; in vec4 row1; in vec4 tintA;
out vec3 vAt; out vec3 vNormal; out vec3 vCell; flat out vec4 vTint; flat out float vSeed, vPart; flat out vec3 vSize;
const vec3 FACE[36] = vec3[36](
	vec3(0,0,0),vec3(1,0,0),vec3(1,0,1),vec3(0,0,0),vec3(1,0,1),vec3(0,0,1), vec3(1,1,0),vec3(0,1,0),vec3(0,1,1),vec3(1,1,0),vec3(0,1,1),vec3(1,1,1),
	vec3(0,1,0),vec3(0,0,0),vec3(0,0,1),vec3(0,1,0),vec3(0,0,1),vec3(0,1,1), vec3(1,0,0),vec3(1,1,0),vec3(1,1,1),vec3(1,0,0),vec3(1,1,1),vec3(1,0,1),
	vec3(0,0,1),vec3(1,0,1),vec3(1,1,1),vec3(0,0,1),vec3(1,1,1),vec3(0,1,1), vec3(0),vec3(0),vec3(0),vec3(0),vec3(0),vec3(0));
const vec3 WAY[6] = vec3[6](vec3(0,-1,0), vec3(0,1,0), vec3(-1,0,0), vec3(1,0,0), vec3(0,0,1), vec3(0,0,-1));
void main() {
	vec3 p = FACE[gl_VertexID];
	vNormal = WAY[gl_VertexID / 6];
	vCell = p * row1.xyz;
	vAt = row0.xyz + vCell; vTint = tintA; vSeed = row1.w; vPart = row0.w; vSize = row1.xyz;
	// A rooftop radar sweeps around its spindle once in about half a minute.
	if (vPart == 5.0) {
		float angle = uTime * 0.21 + vSeed * 18.0;
		mat2 spin = mat2(cos(angle), sin(angle), -sin(angle), cos(angle));
		vAt.xy = row0.xy + spin * (vCell.xy - 0.5 * vSize.xy);
		vNormal.xy = spin * vNormal.xy;
	}
	gl_Position = place(vAt);
}`;

export const TOWER_FRAGMENT = `
${LIGHT}${HASH}
in vec3 vAt; in vec3 vNormal; in vec3 vCell; flat in vec4 vTint; flat in float vSeed, vPart; flat in vec3 vSize;
// Pictograms on low-resolution restaurant screens. Each sign keeps its own clock.
float disc(vec2 p, float radius) {
	return 1.0 - smoothstep(radius - 0.023, radius + 0.023, length(p));
}
float poster(vec2 p, float page, float t) {
	vec2 a = abs(p);
	if (page < 1.0) {
		float pad = disc((p + vec2(0.0, 0.26)) * vec2(0.73, 1.0), 0.34);
		float toes = max(disc(vec2(a.x - 0.24, p.y - 0.45), 0.18), disc(vec2(a.x - 0.60, p.y - 0.15), 0.15));
		return max(pad, toes);
	}
	if (page < 2.0) {
		float bowl = disc(p * vec2(1.0, 1.25), 0.79) * step(p.y, 0.01);
		float steam = abs(p.x + 0.053 * sin(13.0 * p.y - t * 4.0));
		return max(bowl, step(0.13, p.y) * step(p.y, 0.67) * step(min(steam, abs(steam - 0.32)), 0.043));
	}
	if (page < 3.0) {
		float cup = step(a.x, 0.43 + 0.12 * p.y) * step(abs(p.y + 0.16), 0.5);
		float straw = step(abs(p.x - 0.31 * p.y), 0.062) * step(0.4, p.y) * step(p.y, 0.8);
		float pearls = disc(vec2(abs(a.x - 0.11), p.y + 0.48), 0.084);
		return max(max(cup - pearls, straw), step(a.x, 0.56) * step(abs(p.y - 0.36), 0.06));
	}
	if (page < 4.0) {
		vec2 eye = vec2(a.x - 0.34, p.y - 0.10);
		float owl = max(disc(p, 0.68), step(a.x, 0.64) * step(0.22, p.y) * step(p.y, a.x + 0.09));
		return owl - disc(eye, 0.24) + disc(eye, 0.105) - step(a.x, 0.32 + p.y) * step(p.y, -0.17);
	}
	float wave = 0.14 + 0.45 * abs(sin(floor(p.x * 7.0) * 0.84 + t * 2.2));
	return step(a.y, wave) * step(0.28, fract(p.x * 7.0)) * step(a.x, 0.89);
}
// A scrolling five-row menu: PUP / TEA.
float menu(vec2 p) {
	const int letters[8] = int[8](31716, 23407, 31716, 0, 29842, 31143, 11245, 0);
	ivec2 cell = ivec2(floor(mod(p, vec2(32, 5))));
	if (cell.x % 4 == 3) return 0.0;
	return float((letters[cell.x / 4] >> (14 - cell.y * 3 - cell.x % 4)) & 1);
}
vec3 screenLight(vec2 uv, float seed) {
	float t = uTime * (0.64 + 0.39 * seed) + seed * 83.0;
	float page = mod(floor(t / 4.2), 5.0);
	float fade = smoothstep(0.0, 0.25, min(mod(t, 4.2), 4.2 - mod(t, 4.2)));
	float glitch = smoothstep(0.988, 1.0, sin(t * 1.4));
	uv.x += 0.034 * glitch * step(0.67, hash(vec2(floor(uv.y * 9.0), seed)));
	vec2 grid = uv * vec2(32, 54);
	vec2 p = (floor(grid) + 0.5) / vec2(32, 54);
	float ink = poster((p - vec2(0.5, 0.60)) * vec2(2.0, 3.4), page, t) * fade * step(0.25, p.y) * step(p.y, 0.91);
	if (uv.y < 0.21 && uv.y > 0.08) ink = menu(vec2(uv.x * 19.0 + t * 1.8, (0.21 - uv.y) * 38.0)) * 0.68;
	vec2 gFw = max(fwidth(grid), vec2(1e-4));
	vec2 led = 1.0 - smoothstep(0.42 - gFw * 0.5, 0.42 + gFw * 0.5, abs(fract(grid) - 0.5));
	float resolve = 1.0 - smoothstep(0.32, 0.78, max(gFw.x, gFw.y));
	float scan = mix(0.90, 0.80 + 0.20 * led.x * led.y, resolve);
	vec3 light = mix(vTint.rgb, uKey, 0.34);
	return (vTint.rgb * 0.11 + light * (0.10 + 0.84 * ink)) * scan;
}

out vec4 color;
void main() {
	// The same grid wraps the front and sides. Each pair of rooms belongs to one flat.
	bool side = abs(vNormal.x) > 0.5;
	float u = side ? vCell.y : vCell.x, v = vCell.z;
	float span = side ? vSize.y : vSize.x;
	float across = min(u, span - u);
	float cap = vSize.z - v;
	float aa = max(0.001, max(fwidth(u), fwidth(v)));
	vec3 wall = mix(uHaze * 0.29, uAmbient * 0.68, 0.46) * (0.75 + 0.3 * vSeed);
	wall *= side ? 0.60 : 1.24;
	vec3 lit = wall;
	if (vNormal.z > 0.5) {
		lit = wall * 1.28;
	} else if (vPart > 0.5) {
		// Louvred plant rooms, radio masts and banded water tanks.
		if (vPart > 4.5) lit = wall * 1.42;
		else if (vPart > 3.5) {
			bool panel = vNormal.y < -0.5;
			if (panel && across > 0.16 && cap > 0.16 && v > 0.16) {
				vec2 uv = vec2(u / span, v / vSize.z);
				lit = screenLight(uv, vSeed);
			}
		} else if (vPart > 2.5) lit *= (0.72 + 0.62 * sin(3.14 * u / span)) * (0.5 + 0.5 * step(0.14, fract(v * 1.35)));
		else if (vPart < 1.5) lit *= 0.56 + 0.6 * step(0.28, fract(v * 3.0));
		else lit += vec3(0.60, 0.054, 0.028) * step(cap, 0.34) * smoothstep(0.64, 1.0, sin(uTime * 2.3 + vSeed * 61.0));
	} else {
		vec2 g = vec2(u / span * floor(span / 1.65), v / 2.9);
		vec2 id = floor(g), f = fract(g);
		float floorLight = hash(vec2(vSeed * 111.0, id.y));
		float home = hash(vec2(floor(id.x * 0.5), id.y) + vSeed * 91.0);
		float office = step(0.6, fract(vSeed * 5.7));
		float group = mix(home, floorLight, 0.20 + 0.54 * office);
		float on = smoothstep(0.51, 0.61, group + 0.095 * sin(uTime * 0.41 + home * 27.0));
		float close = 1.0 - smoothstep(54.0, 125.0, vAt.y);
		vec2 edge = abs(f - vec2(0.50, 0.535)) - vec2(0.35 + office * 0.09, 0.275);
		vec2 blur = vec2(0.20, 0.11) * aa;
		vec2 opening = 1.0 - smoothstep(-blur, blur, edge);
		float pane = opening.x * opening.y * step(0.72, cap);
		vec3 lamp = mix(uKey * vec3(0.81, 0.65, 0.49), mix(uKey, vTint.rgb, 0.45), step(0.44, floorLight));
		float floorLine = fadeBetween(0.12 + aa * 0.16, 0.12 - aa * 0.16, f.y) * (1.0 - smoothstep(0.35, 0.85, aa));
		lit *= 1.0 - 0.34 * floorLine;
		pane *= 1.0 - smoothstep(0.48, 1.08, aa);
		lit = mix(lit, wall * 0.35 + lamp * on * (0.24 + 0.39 * home) * (0.64 + 0.43 * f.y), pane);
		// A balcony casts a shadow below its slab. Fade the railings before they become specks.
		if (office < 0.5 && close > 0.0 && cap > 0.9) {
			float fw = aa * 0.16;
			float rail = smoothstep(0.31 - fw, 0.31 + fw, f.y) * (1.0 - smoothstep(0.36 - fw, 0.36 + fw, f.y));
			float slab = smoothstep(0.10 - fw, 0.10 + fw, f.y) * (1.0 - smoothstep(0.18 - fw, 0.18 + fw, f.y));
			lit = mix(lit, wall * (1.44 + 0.46 * slab), close * max(rail, slab));
			lit *= 1.0 - close * 0.50 * (1.0 - smoothstep(0.10 - fw, 0.10 + fw, f.y));
		}
		lit *= 0.64 + 0.36 * smoothstep(0.07, 0.58, cap);
		if (cap < 0.19) lit = wall * 1.65;
		if (side && fract(vSeed * 7.3) > 0.75 && cap > 1.4 && v > 6.0 && u < 0.96) {
			float glyph = step(0.21, fract(v * 0.8)) * step(0.25, u) * step(u, 0.77);
			lit = wall * 0.5 + vTint.rgb * (0.13 + glyph * 0.59);
		}
		if (side && vSeed < 0.36 && abs(u - span + 0.58) < 0.36) {
			float lift = 0.5 + 0.46 * sin(uTime * 0.31 + vSeed * 53.0);
			lit = wall * 0.38 + uKey * 0.52 * step(abs(v - lift * vSize.z), 0.59);
		}
		lit += vTint.rgb * (1.0 - smoothstep(6.0, 27.0, v)) * 0.068;
	}
	// Oblique light on a cornice and the edge nearest the moon.
	float ridge = 1.0 - smoothstep(0.02, 0.18 + aa, across);
	float trim = 1.0 - smoothstep(0.05, 0.24 + aa, cap);
	float far = smoothstep(42.0, 205.0, vAt.y);
	float lightSide = 0.5 + dot(vNormal, vec3(-0.32, -0.20, 0.32));
	if (vPart < 0.5) {
		lit += mix(uHaze, uKey, 0.48) * (ridge * 0.18 + trim * 0.33) * lightSide;
		lit += mix(vTint.rgb, uLow, 0.61) * 0.14 * exp(-max(0.0, vAt.z - 8.0) * 0.13);
	}
	// Distance softens the contrast without washing out mid-ground towers.
	vec3 air = mix(uHaze, uMiddle, 0.30) * (0.48 + 0.48 * far);
	air += (uLow * 0.19 + uKey * 0.080) * (far + 0.22) * (0.64 + lightSide * 0.41);
	float fog = min(0.86, 1.0 - exp(-max(0.0, length(vAt.xy - uEye.xy) - 22.0) * 0.0074));
	if (vPart == 4.0) fog *= 0.65 + 0.31 * far;
	vec3 finalTower = dusk(mix(calm(lit), air, fog));
	float tri = hash(gl_FragCoord.xy) + hash(gl_FragCoord.xy + vec2(19.7, 37.3)) - 1.0;
	color = vec4(max(vec3(0.0), finalTower + tri * max(vec3(0.00045), sqrt(max(finalTower, vec3(0.0))) * 0.0042)), 1.0);
}`;

export const SPRITE_VERTEX = `
${PLACE}
in vec4 row0; in vec4 row1; in vec4 tintA;
out vec2 vUv; out vec4 vTint; flat out float vKind; flat out float vParam; flat out vec3 vExtra;
void main() {
	vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
	vec3 at = bend(row0.xyz * vec3(1, 1, uMirror)), streak = row1.xyz * vec3(1, 1, uMirror);
	vec3 toEye = normalize(uEye - at);
	float size = row0.w;
	vUv = corner; vTint = tintA; vKind = row1.w; vParam = row1.z; vExtra = row1.xyz;
	vec3 p;
	if (vKind > 3.5 && vKind < 8.5) {
		p = bend(row0.xyz + vec3(corner * size * vec2(1, (vKind > 6.5 ? 1.5 : 2.2) + row1.y), 0));
	} else if ((vKind > 8.5 && vKind < 9.5) || (vKind > 15.5 && vKind < 16.5)) {
		// Vertical 3D quad aligned with a yaw angle in row1.x and height ratio in row1.y (aim frame and turbo smash target).
		vec3 right = vec3(cos(row1.x), sin(row1.x), 0.0);
		vec3 up = vec3(0.0, 0.0, max(row1.y, 0.5));
		vec3 q = bend((row0.xyz + right * (corner.x * size) + up * (corner.y * size)) * vec3(1.0, 1.0, uMirror));
		// Pull along the view ray so canopies, lids and hazards never clip the brackets without shifting screen position.
		vec3 back = uEye - q;
		float dist = length(back);
		p = q + back / max(dist, 1e-4) * min(0.75, dist * 0.35);
	} else if (vKind > 18.5 && vKind < 19.5) {
		// Upright camera-yawed flame sheet whose upper tongues sweep back in the slipstream (row1: halfH, backSweep, seed).
		vec2 horiz = normalize(vec2(toEye.y, -toEye.x) + vec2(1e-5, 0.0));
		vec3 right = vec3(horiz, 0.0);
		float rise = corner.y * 0.5 + 0.5;
		vec3 worldPos = row0.xyz + right * (corner.x * size) + vec3(0.0, row1.y * rise, corner.y * row1.x);
		p = bend(worldPos * vec3(1.0, 1.0, uMirror));
	} else if (vKind > 19.5 && vKind < 20.5) {
		// Camera-facing translucent energy barrier pulled slightly toward the eye so the transparent centre frames the pup.
		vec2 horiz = normalize(vec2(toEye.y, -toEye.x) + vec2(1e-5, 0.0));
		vec3 right = vec3(horiz, 0.0);
		vec3 up = vec3(0.0, 0.0, max(row1.x, 0.6));
		vec3 q = bend((row0.xyz + right * (corner.x * size) + up * (corner.y * size)) * vec3(1.0, 1.0, uMirror));
		vec3 back = normalize(uEye - q);
		p = q + back * 0.35;
	} else if (vKind > 20.5 && vKind < 21.5) {
		// Ground wake / ignition shockwave (row1.y < 1.5) lies flat on the road; smash impact blast (row1.y >= 1.5) faces the camera.
		if (row1.y < 1.5) {
			p = bend(row0.xyz + vec3(corner.x * size, corner.y * row1.x, 0.0));
		} else {
			vec2 horiz = normalize(vec2(toEye.y, -toEye.x) + vec2(1e-5, 0.0));
			vec3 right = vec3(horiz, 0.0);
			vec3 up = vec3(0.0, 0.0, 1.0);
			p = bend((row0.xyz + right * (corner.x * size) + up * (corner.y * row1.x)) * vec3(1.0, 1.0, uMirror));
		}
	} else {
		// Celebration shapes (kind >= 10) stay unstretched camera-facing billboards.
		vec3 aim = vKind > 9.5 ? vec3(0.0) : streak;
		vec3 along = length(aim) > 1e-4 ? normalize(aim - toEye * dot(aim, toEye) + 1e-5) : normalize(cross(toEye, vec3(1, 0, 0)));
		vec3 across = normalize(cross(along, toEye));
		p = at + across * corner.x * size + along * corner.y * size + aim * (corner.y * 0.5 + 0.5);
	}
	gl_Position = uView * vec4(p, 1.0);
	// Marks and road-hugging pressure wakes stay off the mirror pass so the wet asphalt does not double them.
	if (uMirror < 0.0 && ((vKind > 3.5 && vKind < 8.5) || (vKind > 20.5 && vKind < 21.5 && row1.y < 1.5))) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`;

export const SPRITE_FRAGMENT = `
${HASH}
in vec2 vUv; in vec4 vTint; flat in float vKind; flat in float vParam; flat in vec3 vExtra;
out vec4 color;
void main() {
	float r = length(vUv);
	float a;
	if (vKind < 0.5) {
		// Pinpoint hot spark core with zero-clipped halo so bright hits stay crisp without washing out hazards.
		float t = fadeBetween(0.96, 0.0, r);
		a = t * t * (0.28 + 0.72 * t * t);
	} else if (vKind < 1.5) {
		// Soft vapor puff fading cleanly to zero before the quad edge.
		float t = fadeBetween(0.96, 0.0, r);
		a = t * t * 0.44;
	} else if (vKind < 3.5) {
		// Derivative-filtered streak spine stays crisp across resolutions with tapered ends.
		float fwX = max(fwidth(vUv.x), 0.04);
		float fwY = max(fwidth(vUv.y), 0.04);
		float core = fadeBetween(0.32 + fwX, 0.0, abs(vUv.x));
		float glow = fadeBetween(0.96, 0.0, abs(vUv.x));
		float ends = fadeBetween(0.98, max(0.18, 0.98 - fwY * 2.4), abs(vUv.y));
		a = (core * 0.72 + glow * glow * 0.28) * ends;
	} else if (vKind < 8.5) {
		// Painted on the road: derivative-antialiased chevrons, hazard cross and throw-side arrows.
		vec2 q = abs(vUv);
		float line, fw;
		if (vKind > 6.5) {
			float arg = ((vKind > 7.5 ? vUv.x : -vUv.x) + q.y * 0.55) * 1.1 - uTime * 1.6;
			line = abs(fract(arg) - 0.5);
			fw = clamp(fwidth(arg) * 1.1, 0.008, 0.08);
		} else if (vKind > 5.5) {
			line = abs(q.x - q.y);
			fw = clamp(fwidth(line) * 1.1, 0.008, 0.08);
		} else {
			float arg = (vUv.y + (vKind < 4.5 ? q.x : -q.x) * 0.55) * 1.1 - uTime * (vKind < 4.5 ? 1.6 : -1.6);
			line = abs(fract(arg) - 0.5);
			fw = clamp(fwidth(arg) * 1.1, 0.008, 0.08);
		}
		float edgeFw = clamp(max(fwidth(q.x), fwidth(q.y)) * 1.2, 0.012, 0.10);
		float core = fadeBetween(0.165 + fw, 0.165 - fw, line);
		float rim = fadeBetween(0.23 + fw, 0.15, line) * 0.20;
		a = (core + rim) * fadeBetween(0.98, 0.98 - edgeFw * 2.4, max(q.x, q.y));
		// It covers the road like paint: light added to a blue road would turn the red pink.
		color = vec4(vTint.rgb * vTint.a * a * mix(1.0, 0.45, core), min(a * vTint.a, 1.0));
		return;
	} else if (vKind < 9.5) {
		// Fine chamfered corner brackets matching the HUD; vParam=1 locks a crisp perimeter on the perfect beat.
		vec2 q = abs(vUv);
		float d = max(max(q.x, q.y) - 0.88, (q.x + q.y - 1.48) * 0.7071068);
		float fw = max(fwidth(d), 0.006);
		float core = fadeBetween(mix(0.022, 0.03, vParam) + fw, 0.004, abs(d));
		float halo = exp(-abs(d) * 19.0) * mix(0.22, 0.30, vParam);
		float corners = smoothstep(0.32, 0.38, min(q.x, q.y));
		float mask = mix(corners, 0.48 + 0.52 * corners, vParam);
		a = (core + halo) * mask * fadeBetween(0.98, 0.93, max(q.x, q.y));
	} else if (vKind < 10.5) {
		// Crescent moon for the moon-window stall with derivative-antialiased horns.
		float fw = clamp(fwidth(r) * 1.25, 0.012, 0.08);
		float cut = length(vUv - vec2(0.28, 0.18));
		a = fadeBetween(0.74 + fw, 0.74 - fw, r) * smoothstep(0.55 - fw, 0.55 + fw, cut);
	} else if (vKind < 11.5) {
		// Four-point sparkle star for the moon window and pagoda chimes.
		vec2 q = abs(vUv);
		float fw = clamp(max(fwidth(q.x), fwidth(q.y)) * 1.2, 0.012, 0.08);
		float flare = max(
			fadeBetween(0.14 + fw, 0.0, q.x) * fadeBetween(0.94, 0.06, q.y),
			fadeBetween(0.14 + fw, 0.0, q.y) * fadeBetween(0.94, 0.06, q.x));
		a = max(flare, fadeBetween(0.30 + fw, 0.0, r)) * fadeBetween(0.98, 0.88, r);
	} else if (vKind < 12.5) {
		// Slender tilted leaf for the birdhouse stall.
		vec2 p = mat2(0.8, -0.6, 0.6, 0.8) * vUv;
		float d = length(vec2(p.x * 1.15, p.y * 2.1)) - 0.82;
		float fw = clamp(fwidth(d) * 1.25, 0.018, 0.12);
		a = fadeBetween(fw, -fw, d) * (0.76 + 0.24 * fadeBetween(0.10, 0.0, abs(p.y)));
	} else if (vKind < 13.5) {
		// Crisp square pixel block for the arcade cabinet.
		vec2 q = abs(vUv);
		float fw = clamp(max(fwidth(q.x), fwidth(q.y)) * 1.2, 0.01, 0.07);
		a = fadeBetween(0.72 + fw, 0.72 - fw, max(q.x, q.y));
	} else if (vKind < 14.5) {
		// Envelope with the dark fold of its flap, for the letterbox.
		vec2 q = abs(vUv);
		float fw = clamp(max(fwidth(q.x), fwidth(q.y)) * 1.2, 0.01, 0.07);
		float body = fadeBetween(0.78 + fw, 0.78 - fw, q.x) * fadeBetween(0.54 + fw, 0.54 - fw, q.y);
		float crease = abs(vUv.y + 0.08 - q.x * 0.75);
		float flap = fadeBetween(0.055 + fw, 0.015, crease);
		a = body * (1.0 - 0.68 * flap);
	} else if (vKind < 15.5) {
		// Glossy boba pearl for the milk-tea stall.
		float fw = clamp(fwidth(r) * 1.25, 0.012, 0.08);
		a = fadeBetween(0.74 + fw, 0.74 - fw, r) * (0.56 + 0.44 * fadeBetween(0.24 + fw, 0.04, length(vUv - vec2(-0.22, 0.24))));
	} else if (vKind < 16.5 && vParam < 0.5) {
		// Turbo smash target: four clean chamfered corners, the hazard's face left clear.
		vec2 q = abs(vUv);
		float d = max(max(q.x, q.y) - 0.88, (q.x + q.y - 1.6) * 0.7071068);
		float fw = max(fwidth(d), 0.006);
		a = (fadeBetween(0.032 + fw, 0.010, abs(d)) + exp(-abs(d) * 20.0) * 0.20) * smoothstep(0.42, 0.46, min(q.x, q.y)) * fadeBetween(0.98, 0.93, max(q.x, q.y));
	} else if (vKind < 16.5) {
		// Downward double neon chevron hovering above the next smashable hazard.
		float c1 = abs(vUv.y + 0.16 - abs(vUv.x) * 0.82);
		float c2 = abs(vUv.y - 0.34 - abs(vUv.x) * 0.82);
		float ch = min(c1, c2);
		float fw = max(fwidth(ch), 0.008);
		a = (fadeBetween(0.052 + fw, 0.010, ch) + exp(-ch * 14.0) * 0.20) * fadeBetween(0.78, 0.64, abs(vUv.x)) * fadeBetween(0.95, 0.80, abs(vUv.y));
	} else if (vKind < 17.5) {
		// Soft curling steam and far horizontal mist bands tinted by nearby neon (vParam carries a per-wisp phase).
		float drift = vParam * 6.28318 + uTime * 0.9;
		vec2 w = vUv + vec2(sin(vUv.y * 2.8 + drift) * 0.14, cos(vUv.x * 2.4 - drift * 0.7) * 0.08);
		float core = 1.0 - smoothstep(0.0, 0.96, length(w * vec2(1.0, 1.15)));
		float wisp = 0.72 + 0.28 * sin(w.x * 4.2 + drift) * cos(w.y * 3.6 - drift * 0.6);
		a = core * core * wisp * fadeBetween(0.98, 0.78, r) * 0.40;
	} else if (vKind < 18.5) {
		// Faint downward volumetric light cone under street lamps and large storefront signs.
		float drop = clamp(0.5 - vUv.y * 0.5, 0.0, 1.0);
		float spread = 0.18 + drop * 0.74;
		float side = 1.0 - smoothstep(0.0, spread, abs(vUv.x));
		float topSoft = smoothstep(0.0, 0.14, drop);
		float tailFade = 1.0 - smoothstep(0.22, 0.98, drop);
		a = side * side * topSoft * tailFade * fadeBetween(0.98, 0.86, abs(vUv.x)) * 0.32;
	} else if (vKind < 19.5) {
		// The turbo flame, by how much each bit of gas has left to burn: near white at the root, blue, then a deep blue tip.
		vec2 at = vUv * 0.5 + 0.5 + uHis;
		float left = texture(uFlame, at).r;
		// Finer licks than the sheet can hold, climbing with the gas.
		float lick = noise(vec2(at.x * 58.0, at.y * 15.0 - uTime * 19.0)) * 0.6 + noise(vec2(at.x * 110.0, at.y * 30.0 - uTime * 29.0)) * 0.4;
		left = clamp(left - (1.0 - left * 0.8) * max(0.0, lick - 0.32) * 0.62, 0.0, 1.0);
		// Burning gas glows where it meets the air, so its edges are the bright part and its inside is clear.
		vec2 e = vec2(2.0 / 288.0, 2.0 / 252.0);
		vec2 slope = vec2(texture(uFlame, at + vec2(e.x, 0)).r - texture(uFlame, at - vec2(e.x, 0)).r, texture(uFlame, at + vec2(0, e.y)).r - texture(uFlame, at - vec2(0, e.y)).r);
		float front = smoothstep(0.03, 0.45, length(slope)) * smoothstep(0.02, 0.2, left);
		float veil = smoothstep(0.03, 0.35, left), body = smoothstep(0.25, 0.8, left), core = smoothstep(0.7, 1.0, left);
		vec3 light = vec3(0.004, 0.04, 0.95) * veil * 0.42 + vec3(0.004, 0.20, 1.15) * body * 0.50 + vec3(0.26, 0.62, 0.8) * core * core * 0.75;
		light += mix(vec3(0.01, 0.20, 1.4), vec3(0.28, 0.80, 1.3), body) * front * (0.42 + 0.5 * body);
		color = vec4(light * 1.7 * vTint.a * smoothstep(0.06, 0.2, at.y), 0.0);
		return;
	} else if (vKind < 20.5) {
		// Volumetric ovoid hex-lattice energy shield: clear centre, subtle curved hex tiles at rim & slow highlight sweep, bottom fades to road.
		float rad = length(vUv);
		if (rad > 0.99) discard;
		float zDome = sqrt(max(0.0, 1.0 - rad * rad));
		// Project onto curved 3D ovoid surface so hex facets wrap with genuine volume.
		vec2 sp = vUv / (0.58 + 0.42 * zDome) * 4.2 + vec2(0.0, -uTime * 0.22);
		vec2 rHex = vec2(1.0, 1.73205);
		vec2 hHex = rHex * 0.5;
		vec2 aHex = mod(sp, rHex) - hHex;
		vec2 bHex = mod(sp - hHex, rHex) - hHex;
		vec2 gHex = dot(aHex, aHex) < dot(bHex, bHex) ? aHex : bHex;
		float hexD = 0.5 - max(abs(gHex.x), dot(abs(gHex), normalize(rHex)));
		float hexLine = smoothstep(0.065, 0.015, hexD);
		float hexCell = smoothstep(0.02, 0.14, hexD);
		// Asymmetric grazing Fresnel (never an even flat white ring) + fade smoothly toward the road at bottom.
		float fresnel = pow(smoothstep(0.46, 0.94, rad), 2.4) * fadeBetween(0.99, 0.90, rad);
		float asym = 0.35 + 0.65 * clamp(dot(normalize(vUv + vec2(1e-4)), normalize(vec2(sin(uTime * 0.7), 0.75))) * 0.5 + 0.5, 0.0, 1.0);
		float bottomFade = smoothstep(-0.98, -0.30, vUv.y);
		// Single slow diagonal specular highlight gliding over the hex surface (~0.55 Hz).
		float sweep = exp(-pow((vUv.x * 0.74 + vUv.y * 0.66 - sin(uTime * 1.1) * 0.62) * 3.4, 2.0)) * smoothstep(0.28, 0.92, rad) * fadeBetween(0.98, 0.88, rad);
		float edgeHex = fresnel * asym * (0.28 + 0.72 * hexLine);
		float sweepHex = sweep * (0.22 * hexCell + 0.78 * hexLine);
		float mask = (edgeHex * 0.42 + sweepHex * 0.52) * bottomFade;
		vec3 col = mix(vTint.rgb, vec3(0.92, 0.99, 1.0), clamp(sweep * 0.55 + hexLine * 0.28, 0.0, 1.0));
		color = vec4(col * mask * vTint.a, 0.0);
		return;
	} else if (vKind < 21.5) {
		// Kind 21: swept V-shaped ground air-wake (mode 0) or torn starburst shockwave / smash blast (mode >= 1).
		if (vExtra.y < 0.5) {
			float ax = abs(vUv.x);
			float along = vUv.y * 0.5 + 0.5;
			float n = noise(vec2(vUv.x * 4.2, vUv.y * 3.6 + uTime * 7.2));
			float n2 = noise(vec2(vUv.x * 8.5, vUv.y * 6.5 + uTime * 11.0));
			float wing = 0.14 + (1.0 - along) * 0.66;
			float plume = exp(-pow((ax - wing) * 5.2, 2.0)) * (0.55 + 0.75 * n) * (0.65 + 0.35 * n2);
			float spray = smoothstep(0.10, 0.88, ax) * fadeBetween(0.96, 0.45, ax) * n * 0.38;
			float endFade = smoothstep(0.0, 0.22, along) * fadeBetween(0.98, 0.65, along);
			float boxFade = fadeBetween(0.98, 0.80, ax);
			vec3 wakeCol = mix(vec3(0.06, 0.42, 1.0), vec3(0.84, 0.96, 1.0), 0.3 * smoothstep(0.35, 0.95, plume));
			color = vec4(wakeCol * (plume * 0.9 + spray) * endFade * boxFade * vTint.a, 0.0);
			return;
		} else {
			float p = clamp(vExtra.z, 0.0, 1.0);
			float ang = atan(vUv.y, vUv.x);
			float j = noise(vec2(ang * 3.4 + p * 2.5, r * 5.0 - p * 4.0));
			float rays = pow(0.5 + 0.5 * sin(ang * 9.0 + j * 4.5), 3.0);
			float front = exp(-pow((r - (0.14 + 0.74 * p)) * 10.5, 2.0)) * (0.45 + 0.85 * j);
			float core = (vExtra.y > 1.5 ? exp(-r * r * 14.0) * (1.0 - p) * 1.4 : 0.0);
			float spikes = rays * smoothstep(0.08, 0.35, r) * fadeBetween(0.96, 0.32 + 0.45 * p, r) * (1.0 - p * 0.7);
			float fade = (1.0 - p) * fadeBetween(0.98, 0.82, r);
			vec3 blastCol = mix(vTint.rgb, vec3(0.92, 0.98, 1.0), clamp(core + front * 0.65, 0.0, 1.0));
			color = vec4(blastCol * (front * 0.95 + spikes * 0.65 + core) * fade * vTint.a, 0.0);
			return;
		}
	} else {
		// Kind 22: tumbling hexagonal shield shard (foreshortens and spins cleanly as it flies off on impact).
		float spin = uTime * 11.0 + vExtra.z * 9.0;
		float flip = max(0.22, abs(cos(uTime * 15.0 + vExtra.x * 6.0)));
		float cs = cos(spin), sn = sin(spin);
		vec2 p = mat2(cs, -sn, sn, cs) * vUv;
		p.y /= flip;
		vec2 q = abs(p);
		float hex = max(q.x * 0.866025 + q.y * 0.5, q.y) - 0.72;
		float fw = clamp(fwidth(hex) * 1.2, 0.02, 0.12);
		float face = fadeBetween(fw, -fw, hex);
		float rim = fadeBetween(0.14 + fw, 0.0, abs(hex));
		vec3 shardCol = mix(vTint.rgb, vec3(0.95, 1.0, 1.0), rim * 0.75 + (1.0 - flip) * 0.35);
		color = vec4(shardCol * (face * 0.45 + rim * 0.85) * vTint.a, 0.0);
		return;
	}
	color = vec4(vTint.rgb * vTint.a * a, 0.0);
}`;

const POINT = `
/** Where a point of the picture lies in the street, as the bent road shows it. */
vec3 pointAt(vec2 uv) {
	vec4 p = uUnview * vec4(vec3(uv, texture(uDepth, uv).r) * 2.0 - 1.0, 1.0);
	return p.xyz / p.w;
}
`;

/** Half as wide as the picture: the light that hangs in the wet air (rgb), and how open a place is to the light around it (a). */
export const AIR_FRAGMENT = `
${LIGHT}${HASH}${POINT}
in vec2 vUv; out vec4 color;
float openness(vec3 at, float away, float grain) {
	vec2 e = uTexel;
	vec3 l = at - pointAt(vUv - vec2(e.x, 0)), r = pointAt(vUv + vec2(e.x, 0)) - at, d = at - pointAt(vUv - vec2(0, e.y)), u = pointAt(vUv + vec2(0, e.y)) - at;
	vec3 n = normalize(cross(dot(l, l) < dot(r, r) ? l : r, dot(d, d) < dot(u, u) ? d : u));
	const float REACH = 0.7;
	vec2 wide = vec2(1.0 / uAspect, 1.0) * REACH * uShare / away;
	float shut = 0.0;
	for (int i = 0; i < 9; i++) {
		float k = (float(i) + grain) / 9.0, turn = (float(i) + grain) * 2.39996;
		vec3 v = pointAt(vUv + vec2(cos(turn), sin(turn)) * k * wide) - at;
		float square = dot(v, v);
		shut += max(dot(v, n) - 0.012 - 0.003 * away, 0.0) / (square + 0.02) * fadeBetween(REACH * 1.4, REACH * 0.7, sqrt(square));
	}
	return max(0.0, 1.0 - shut * 0.75 / 9.0);
}
void main() {
	vec3 at = pointAt(vUv), ray = at - uEye;
	float away = length(ray), grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
	ray /= away;
	float open = away < 60.0 ? mix(openness(at, away, grain), 1.0, smoothstep(30.0, 60.0, away)) : 1.0;
	// Along the line of sight, mist takes up the light of signs and lamps: thick on the wet road, thin above it, in drifts.
	float end = min(away, 52.0), was = 0.0;
	vec3 sum = vec3(0);
	for (int i = 0; i < 10; i++) {
		float next = end * pow(float(i + 1) / 10.0, 1.5);
		vec3 p = uEye + ray * mix(was, next, grain);
		p.xz -= uBend * pow(max(p.y, 0.0), 2.0);
		float drift = noise(vec2(p.x * 0.5 + uTime * 0.12, (p.y + uDistance) * 0.28) + p.z * 0.7);
		vec3 light = streetLight(p.xy, 1.0 + max(p.z, 0.0) * 0.5);
		// Only where a lamp or a window is strong does the air shine; near him it is clear.
		light *= smoothstep(0.25, 1.6, max(light.r, max(light.g, light.b))) * smoothstep(3.5, 12.0, mix(was, next, grain));
		sum += light * exp(-max(p.z, 0.0) * 0.30) * (0.2 + 1.9 * drift * drift) * step(abs(p.x), 6.4) * mix(0.3, 1.0, smoothstep(2.6, 5.2, abs(p.x))) * (next - was); // the lanes stay clear
		was = next;
	}
	sum = calm(sum) * 0.0050;
	sum /= 1.0 + 3.0 * max(sum.r, max(sum.g, sum.b));
	// The flame's own halo in the mist: the whole of its light along the line, in one stroke.
	vec3 lamp = uLamp.xyz - uEye;
	float along = dot(lamp, ray), aside = sqrt(max(dot(lamp, lamp) - along * along, 0.0) + 0.5);
	sum += LAMP * uLamp.w * 0.008 * (atan((away - along) / aside) + atan(along / aside)) / aside;
	color = vec4(sum, open);
}`;

/** Takes the grain out of the picture above without crossing an edge. */
export const SETTLE_FRAGMENT = `
${POINT}
in vec2 vUv; out vec4 color;
void main() {
	float away = distance(pointAt(vUv), uEye);
	vec4 sum = vec4(0);
	float all = 0.0;
	for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) {
		vec2 at = vUv + vec2(x, y) * uTexel;
		float same = max(0.001, 1.0 - abs(distance(pointAt(at), uEye) - away) / (0.05 * away + 0.1));
		sum += texture(uAir, at) * same;
		all += same;
	}
	color = sum / all;
}`;

export const WEATHER_FRAGMENT = `
${HASH}${POINT}
in vec2 vUv; out vec4 color;
void main() {
	vec2 at = vUv;
	if (uLamp.w > 0.05) {
		// Hot air over the flame bends the light of what is behind it.
		vec3 ray = pointAt(vUv) - uEye, lamp = uLamp.xyz + vec3(0, 0, 0.7) - uEye;
		float away = length(ray), along = dot(lamp, ray) / away;
		float heat = uLamp.w * exp(-1.1 * max(dot(lamp, lamp) - along * along, 0.0)) * smoothstep(along + 0.5, along + 2.0, away);
		vec2 p = vUv * vec2(uAspect, 1.0) * 26.0 - vec2(0, uTime * 7.0);
		at += (vec2(noise(p), noise(p + 31.0)) - 0.5) * heat * 0.0032;
	}
	vec3 c = texture(uPicture, at).rgb;
	vec4 air = texture(uAir, vUv);
	if (uBack.z > 0.0) {
		// Layered dark cyberpunk mist, soft diagonal shafts, and distant skyline silhouettes behind title and receipt.
		vec3 spot = pointAt(vUv);
		float behind = max(smoothstep(7.0, 12.0, distance(spot, uEye)), smoothstep(2.6, 3.6, abs(spot.x))) * uBack.z;
		vec2 from = (vUv - uBack.xy) * vec2(uAspect, 1.0);
		float r = length(from);
		float ray = 0.5 + 0.5 * sin(atan(from.y, from.x) * 14.0 + uTime * 0.22);
		// A poster: one bright colour, broad still rays from behind him, and the town as a flat cut-out.
		vec3 mist = mix(vec3(0.0, 0.30, 0.62), vec3(0.0, 0.10, 0.42), smoothstep(0.1, 1.1, r));
		mist *= 1.0 + 0.34 * smoothstep(0.42, 0.58, ray) * smoothstep(0.1, 0.5, r);
		float sx1 = vUv.x * 13.0 + 0.35, id1 = floor(sx1), fx1 = fract(sx1);
		float h1 = 0.22 + 0.26 * hash(vec2(id1, 3.1)), in1 = step(vUv.y, h1) * step(0.06, fx1);
		mist = mix(mist, vec3(0.0, 0.045, 0.27), in1 * 0.75);
		c = mix(c, mist + c * 0.14, behind * 0.90);
		air *= 1.0 - 0.8 * behind;
		air.a += 0.8 * behind;
	}
	// What glows by itself is not darkened by a corner.
	float shade = mix(air.a, 1.0, smoothstep(0.7, 2.5, max(c.r, max(c.g, c.b))));
	color = vec4(c * shade + air.rgb, 1.0);
}`;

/**
 * The water on the road: how high it stands (r) and how fast it rises (g), 6.6 cm a cell. It lies still in the street, and
 * so moves through a window of 25.6 m that wraps round. uWave: the street's place in it, and a number for this step.
 */
export const WATER_FRAGMENT = `
${HASH}
in vec2 vUv; out vec4 color;
float drop(vec2 to, float size) { return exp(-dot(to, to) / (size * size)); }
void main() {
	vec2 at = vec2((vUv.x - 0.5) * 8.4, mod(vUv.y * 25.6 - uWave.x + 6.0, 25.6) - 6.0);
	vec4 here = texture(uWater, vUv);
	float around_ = (texture(uWater, vUv + vec2(uTexel.x, 0)).r + texture(uWater, vUv - vec2(uTexel.x, 0)).r + texture(uWater, vUv + vec2(0, uTexel.y)).r + texture(uWater, vUv - vec2(0, uTexel.y)).r) * 0.25;
	float rise = (here.g + (around_ - here.r) * 0.9) * 0.975;
	float high = here.r * 0.995 + rise;
	// The air under his board presses the water aside.
	rise -= uKeep.z * exp(-pow((at.x - uKeep.x) / 0.26, 2.0) - pow((at.y - uKeep.y) / 0.5, 2.0));
	for (int i = 0; i < 4; i++) rise -= uSplash[i].z * drop(at - uSplash[i].xy, 0.22 + 0.25 * uSplash[i].z);
	vec2 cell = floor(vec2(at.x, vUv.y * 25.6) * 1.25);
	if (hash(cell + uWave.y) > 1.0 - uKeep.w) rise -= 0.35 * drop(fract(vec2(at.x, vUv.y * 25.6) * 1.25) - 0.25 - 0.5 * vec2(hash(cell + uWave.y + 3.0), hash(cell + uWave.y + 7.0)), 0.11);
	// New road comes in still.
	color = vec4(at.y > 18.6 || at.y < -5.5 ? vec2(0) : vec2(high, rise), 0, 1);
}`;

export const SHRINK_FRAGMENT = `
in vec2 vUv; out vec4 color;
vec3 take(vec2 o) { return min(textureLod(uPicture, vUv + o * uTexel, 0.0).rgb, vec3(24.0)); }
void main() {
	vec3 sum = take(vec2(0)) * 4.0 + take(vec2(-1, -1)) + take(vec2(1, -1)) + take(vec2(-1, 1)) + take(vec2(1, 1));
	sum = sum * 0.5 / 4.0 + (take(vec2(-2, 0)) + take(vec2(2, 0)) + take(vec2(0, -2)) + take(vec2(0, 2)) + take(vec2(-2, -2)) + take(vec2(2, 2)) + take(vec2(-2, 2)) + take(vec2(2, -2))) * 0.0625 * 1.0;
	sum *= 0.667;
	if (uFirst > 0.5) { float b = max(sum.r, max(sum.g, sum.b)); sum *= smoothstep(0.8, 2.6, b); }
	color = vec4(sum, 1.0);
}`;

export const GROW_FRAGMENT = `
in vec2 vUv; out vec4 color;
void main() {
	vec3 sum = vec3(0);
	for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) sum += texture(uPicture, vUv + vec2(x, y) * uTexel).rgb * float((2 - abs(x)) * (2 - abs(y)));
	color = vec4(sum / 16.0 * uShare, 1.0);
}`;

export const LENS_FRAGMENT = `
${POINT}in vec2 vUv; out vec4 color;
/** How far out of focus: 0 up to uFar metres, 1 well behind it. */
float beyond(vec2 uv) { return smoothstep(uFar, uFar * 3.0, distance(pointAt(uv), uEye)); }
vec3 film(vec3 x) {
	// Narkowicz's fit of the ACES curve with gentle highlight rolloff so neon signs keep their hue instead of clipping flat white.
	x = x / (1.0 + 0.045 * max(x - 1.6, vec3(0.0)));
	x = mat3(0.955, 0.020, 0.025, 0.032, 0.943, 0.025, 0.018, 0.028, 0.954) * x;
	return clamp(x * (2.51 * x + 0.03) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}
void main() {
	vec2 out_ = vUv - uCenter;
	float r = length(out_ * vec2(uAspect, 1.0));
	// Speed smears the street, never the pup: he keeps an oval of sharp picture round him.
	float beside = length((vUv - uKeep.xy) / uKeep.zw);
	float pull = uRush * smoothstep(0.5, 1.15, r) * 0.045 * smoothstep(0.85, 1.5, beside);
	vec3 sum = vec3(0);
	if (pull > 0.0005) {
		// So many steps, about two points apart, that no dots are left for the sharpening to find.
		float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
		for (int i = 0; i < 24; i++) sum += textureLod(uPicture, vUv - out_ * pull * (float(i) + jitter) / 24.0, 0.0).rgb;
		sum /= 24.0;
	} else sum = textureLod(uPicture, vUv, 0.0).rgb;
	// A long lens on the title and the receipt: what lies far behind him melts into soft discs.
	if (uFar > 0.0) {
		float own = beyond(vUv);
		vec4 all = vec4(sum, 1.0) * (1.0 - 0.9 * own);
		float first = 6.2832 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
		for (int i = 1; i < 48; i++) {
			float turn = first + float(i) * 2.39996, reach = sqrt(float(i) / 48.0);
			vec2 at = vUv + vec2(cos(turn) / uAspect, sin(turn)) * reach * 0.014 * max(own, 0.35);
			float theirs = beyond(at);
			all += vec4(min(textureLod(uPicture, at, 1.6 * min(own, theirs)).rgb, vec3(12.0)), 1.0) * smoothstep(reach - 0.15, reach + 0.05, min(own, theirs) + 0.001) * step(0.02, own);
		}
		sum = all.rgb / all.a;
	}
	sum += texture(uBloom, vUv).rgb * 0.105;
	sum *= uBright * (1.0 - 0.3 * smoothstep(0.5, 1.3, r));
	vec3 c = film(sum);
	c = pow(max(c, vec3(0.0)), vec3(1.0 / 2.2));
	// Anchor deep shadows gently so distant towers and wet asphalt stay rich instead of washed-out grey.
	float lum = dot(c, vec3(0.3, 0.55, 0.15));
	c *= 1.0 - 0.09 * (1.0 - smoothstep(0.04, 0.34, lum));
	c = mix(vec3(dot(c, vec3(0.3, 0.55, 0.15))), c, 1.12);
	c = clamp(c + uTint, 0.0, 1.0);
	color = vec4(c, dot(c, vec3(0.3, 0.55, 0.15))); // how light it is, for the next pass
}`;

/**
 * Edges again, on the finished picture. Neon is so bright that the samples of its rim average out to plain white: only
 * here can its steps be seen. Follows an edge both ways to its ends, and moves each point as far as the true line would.
 */
export const SMOOTH_FRAGMENT = `
in vec2 vUv; out vec4 color;
float light(vec2 o) { return textureLod(uPicture, vUv + o * uTexel, 0.0).a; }
const float STEPS[8] = float[](1.0, 1.5, 2.0, 2.0, 2.0, 3.0, 4.0, 8.0);
void main() {
	float m = light(vec2(0)), n = light(vec2(0, 1)), s = light(vec2(0, -1)), e = light(vec2(1, 0)), w = light(vec2(-1, 0));
	float high = max(m, max(max(n, s), max(e, w))), range = high - min(m, min(min(n, s), min(e, w)));
	color = vec4(textureLod(uPicture, vUv, 0.0).rgb, 1.0);
	if (range < max(0.05, high * 0.12)) return;
	float ne = light(vec2(1, 1)), nw = light(vec2(-1, 1)), se = light(vec2(1, -1)), sw = light(vec2(-1, -1));
	bool level = abs(n + s - 2.0 * m) * 2.0 + abs(ne + se - 2.0 * e) + abs(nw + sw - 2.0 * w) >= abs(e + w - 2.0 * m) * 2.0 + abs(ne + nw - 2.0 * n) + abs(se + sw - 2.0 * s);
	float back = level ? s : w, front = level ? n : e;
	float side = abs(back - m) >= abs(front - m) ? -1.0 : 1.0;
	float beyond = side < 0.0 ? back : front, middle = (m + beyond) * 0.5, least = abs(beyond - m) * 0.25;
	vec2 over = level ? vec2(0, side) : vec2(side, 0), along = level ? vec2(1, 0) : vec2(0, 1);
	vec2 way = vec2(0), end = vec2(0);
	bvec2 found = bvec2(false);
	for (int i = 0; i < 8 && !all(found); i++) {
		if (!found.x) { way.x += STEPS[i]; end.x = light(over * 0.5 - along * way.x) - middle; found.x = abs(end.x) >= least; }
		if (!found.y) { way.y += STEPS[i]; end.y = light(over * 0.5 + along * way.y) - middle; found.y = abs(end.y) >= least; }
	}
	float ending = way.x < way.y ? end.x : end.y;
	float shift = (ending < 0.0) != (m < middle) ? 0.5 - min(way.x, way.y) / (way.x + way.y) : 0.0;
	// A lone bright point, such as rain or a far window, gives way to its neighbours a little.
	float lone = smoothstep(0.0, 1.0, abs((2.0 * (n + s + e + w) + ne + nw + se + sw) / 12.0 - m) / range);
	color = vec4(textureLod(uPicture, vUv + over * max(shift, lone * lone * 0.4) * uTexel, 0.0).rgb, 1.0);
}`;

/** To the size of the screen, and crisp: more where the picture is soft, less where it already has contrast. */
export const SHOW_FRAGMENT = `
in vec2 vUv; out vec4 color;
vec3 take(vec2 o) { return textureLod(uPicture, vUv + o, 0.0).rgb; }
void main() {
	vec2 reach = max(uPixel - uTexel, 0.0) * 0.5;
	vec3 c = (take(reach) + take(-reach) + take(vec2(reach.x, -reach.y)) + take(vec2(-reach.x, reach.y))) * 0.25;
	vec2 next = max(uPixel, uTexel);
	vec3 n = take(vec2(0, next.y)), s = take(vec2(0, -next.y)), e = take(vec2(next.x, 0)), w = take(vec2(-next.x, 0));
	vec3 low = min(c, min(min(n, s), min(e, w))), high = max(c, max(max(n, s), max(e, w)));
	vec3 much = sqrt(clamp(min(low, 1.0 - high) / max(high, 0.001), 0.0, 1.0)) * -0.13;
	c = clamp((c + (n + s + e + w) * much) / (1.0 + 4.0 * much), 0.0, 1.0);
	c += (fract(sin(dot(gl_FragCoord.xy + uTime, vec2(41.3, 289.1))) * 29871.3) - 0.5) * 0.010; // no bands in the dark
	color = vec4(c, 1.0);
}`;

/**
 * The turbo flame is a gas. Each step solves how it moves on a small upright sheet that travels with him:
 * hot gas rises, whirls keep turning, and what has left him stays behind when he changes lanes or jumps.
 */
const GAS = `
${HASH}
in vec2 vUv;
out vec4 color;
const vec2 GAS_SIZE = vec2(4.8, 4.2), GAS_LOW = vec2(-2.4, -0.35);
/** How strongly gas burns here: a thin shell around his body, and the edges of the board. */
float burner(vec2 p) {
	float up = clamp(p.y, 0.3, 1.4);
	float shell = length(p - vec2(0.0, up)) - mix(0.48, 0.58, smoothstep(0.5, 1.3, up)) - uFire.y * 0.06;
	float body = fadeBetween(0.10, -0.10, shell);
	float board = fadeBetween(0.68, 0.40, abs(p.x)) * fadeBetween(0.16, 0.03, abs(p.y - 0.08));
	// It comes in jets that wander, open and close.
	float jets = noise(vec2(p.x * 5.0 + 9.0 + sin(uTime * 2.3), uTime * 5.0 - p.y * 1.2)) * 0.65 + noise(vec2(p.x * 12.0 - 5.0, uTime * 11.0 - p.y * 2.0)) * 0.35;
	return max(body, board) * smoothstep(0.22, 0.60, jets);
}
/** The same along the way he went in this step, so that a quick lane change leaves no gaps. */
float trail(vec2 p) {
	float most = 0.0;
	for (int i = 0; i < 6; i++) most = max(most, burner(p + uMove.xy * float(i) / 6.0));
	return most;
}
`;

/** uMove: how far he went across and up in this step, the road's height below him, seconds. uFire: strength, blast, draw. uHis: his speed. */
export const GASFLOW_FRAGMENT = `${GAS}
float spin(vec2 at) {
	return texture(uGas, at + vec2(uTexel.x, 0)).y - texture(uGas, at - vec2(uTexel.x, 0)).y - texture(uGas, at + vec2(0, uTexel.y)).x + texture(uGas, at - vec2(0, uTexel.y)).x;
}
void main() {
	float dt = uMove.w;
	vec2 p = GAS_LOW + vUv * GAS_SIZE, from = vUv + (uMove.xy - texture(uGas, vUv).xy * dt) / GAS_SIZE;
	vec2 v = texture(uGas, from).xy * 0.992;
	float heat = texture(uFlame, from).r;
	v.y += dt * heat * 36.0;
	float here = spin(vUv);
	vec2 slope = vec2(abs(spin(vUv + vec2(uTexel.x, 0))) - abs(spin(vUv - vec2(uTexel.x, 0))), abs(spin(vUv + vec2(0, uTexel.y))) - abs(spin(vUv - vec2(0, uTexel.y))));
	v += dt * 12.0 * here * vec2(slope.y, -slope.x) / (length(slope) + 0.02);
	// The wind of the ride shakes the hot gas.
	vec2 gust = vec2(noise(p * 3.1 + vec2(3.0, -uTime * 9.0)), noise(p * 3.1 + vec2(41.0, -uTime * 9.0))) - 0.5;
	v += dt * gust * vec2(52.0, 60.0) * heat;
	float lit = trail(p) * uFire.x;
	v = mix(v, uHis * 0.6 + vec2(p.x * 3.4, 3.2), lit * 0.35);
	// The ride itself blows it up and back: a steady draught that stretches every tongue.
	v.y += (2.6 - v.y) * dt * 2.5 * smoothstep(0.0, 0.3, heat);
	vec2 away = p - vec2(0.0, 0.85);
	float reach = length(away);
	v += away / (reach + 0.05) * exp(-reach * reach * 1.3) * (uFire.y - uFire.z);
	if (p.y < uMove.z + 0.05) v.y = max(v.y, 0.0);
	if (p.y < uMove.z) v *= 0.0;
	color = vec4(clamp(v, -16.0, 16.0), 0.0, 1.0);
}`;

/** The pressure that keeps the gas from piling up. Burning gas swells. */
export const GASPRESS_FRAGMENT = `${GAS}
void main() {
	vec2 x = vec2(uTexel.x, 0), y = vec2(0, uTexel.y);
	vec4 was = texture(uFlame, vUv);
	float swell = was.g;
	if (uFirst > 0.5) {
		swell = 0.5 * (texture(uGas, vUv + x).x - texture(uGas, vUv - x).x + texture(uGas, vUv + y).y - texture(uGas, vUv - y).y);
		swell -= burner(GAS_LOW + vUv * GAS_SIZE) * uFire.x * 0.05;
	}
	float around = texture(uFlame, vUv + x).r + texture(uFlame, vUv - x).r + texture(uFlame, vUv + y).r + texture(uFlame, vUv - y).r;
	color = vec4((around - swell) * 0.25, swell, 0.0, 1.0);
}`;

export const GASEVEN_FRAGMENT = `${GAS}
void main() {
	vec2 x = vec2(uTexel.x, 0), y = vec2(0, uTexel.y);
	vec2 push = vec2(texture(uFlame, vUv + x).r - texture(uFlame, vUv - x).r, texture(uFlame, vUv + y).r - texture(uFlame, vUv - y).r);
	// Not all of it: the real flame has a third way to go, towards us.
	color = vec4(texture(uGas, vUv).xy - push * 0.75, 0.0, 1.0);
}`;

/** What still burns, carried along by the gas: 1 when it leaves him, 0 when it is spent. */
export const GASBURN_FRAGMENT = `${GAS}
void main() {
	float dt = uMove.w;
	vec2 p = GAS_LOW + vUv * GAS_SIZE;
	vec2 midway = vUv + (uMove.xy - texture(uGas, vUv).xy * dt) * 0.5 / GAS_SIZE;
	vec2 from = vUv + (uMove.xy - texture(uGas, midway).xy * dt) / GAS_SIZE;
	float left = texture(uFlame, from).r;
	// Bilinear reading blurs a little each step; this gives the edge back.
	vec2 e = uTexel;
	float around = 0.25 * (texture(uFlame, from + vec2(e.x, 0)).r + texture(uFlame, from - vec2(e.x, 0)).r + texture(uFlame, from + vec2(0, e.y)).r + texture(uFlame, from - vec2(0, e.y)).r);
	left = clamp(left + (left - around) * 0.30, 0.0, 1.0);
	// Some of it burns out sooner: that tears the top into tongues.
	float quick = noise(vec2(p.x * 6.5 + 3.0, p.y * 1.6 - uTime * 6.5)) * 0.65 + noise(vec2(p.x * 15.0, p.y * 3.4 - uTime * 11.0)) * 0.35;
	left -= dt * (1.7 + 7.2 * smoothstep(0.34, 0.62, quick)) * (1.25 - 0.7 * left);
	left = max(left, trail(p) * uFire.x * (0.74 + 0.26 * noise(vec2(p.x * 9.0 + 2.0, p.y * 2.2 - uTime * 7.0))));
	vec2 inside = smoothstep(vec2(0.0), vec2(0.06), from) * smoothstep(vec2(0.0), vec2(0.06), 1.0 - from);
	if (p.y < uMove.z) left = 0.0;
	color = vec4(max(left, 0.0) * inside.x * inside.y, 0.0, 0.0, 1.0);
}`;
