// Every shader of the street. World axes: x right, y ahead, z up, in metres.

/** Every value a shader may be handed. */
export const UNIFORMS = `
uniform mat4 uView, uShadowView, uUnview;
uniform vec2 uBend, uTexel, uCenter;
uniform vec4 uKeep;
uniform float uMirror, uFogDepth, uIsShop, uGlow, uPupX, uReach, uShells, uFurry, uStrands, uFlash, uRound, uDistance, uTime, uSprint, uMoonSize, uFirst, uShare, uRush, uBright, uAspect, uCalm, uDusk, uAloft;
uniform vec3 uEye, uHaze, uAmbient, uSky, uKey, uKeyFrom, uSignA, uSignB, uSlots[9], uWind, uRim, uWarm, uLine, uEdgeA, uEdgeB, uMoon, uTop, uMiddle, uLow, uTint;
uniform sampler2D uStreet, uColor, uBaked, uSkin, uSurface, uRelief, uPool, uRoadColor, uRoadRelief, uReflection, uPicture, uBloom;
uniform sampler2DShadow uShadow;
uniform vec4 uBones[132];
/** Lights down on the town, so that he and what is after him stand out. Bright signs give way more than dark walls: the detail stays. */
vec3 dusk(vec3 c) { return c * (1.0 - uDusk) / (1.0 + uDusk * 0.45 * max(c.r, max(c.g, c.b))); }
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
/** While he rides, the town steps back: darker and paler. */
vec3 calm(vec3 c) { return mix(c, mix(vec3(dot(c, vec3(0.3, 0.5, 0.2))), c, 1.15) * 0.74, uCalm); }
vec3 fogged(vec3 color, vec3 at, float keep) {
	vec3 toPoint = at - uEye;
	float dist = length(toPoint.xy);
	// Keep near hazards, boxes, owls and lane lines crisp; bring in district aerial perspective past ~28 m.
	float nearClear = smoothstep(20.0, 34.0, dist);
	float far = max(dist - 24.0, 0.0);
	float h = max(at.z, 0.0);
	// Mist clings thicker near the wet street and thins higher up so tall towers separate cleanly.
	float lowBand = 1.0 - smoothstep(1.5, 22.0, h);
	float density = uFogDepth * (0.68 + 0.58 * lowBand);
	float fog = (1.0 - exp(-pow(far * density, 1.28))) * nearClear;
	// Transition from denser horizon haze near the road into cooler upper-air district tint.
	vec3 air = mix(uHaze * 1.12, mix(uMiddle, uHaze, 0.48), smoothstep(2.0, 26.0, h));
	// Gentle lunar forward-scatter brightens distant mist when looking toward the moon.
	vec3 viewDir = toPoint / max(length(toPoint), 1e-4);
	float moonGlow = pow(max(dot(viewDir, uMoon), 0.0), 5.0) * smoothstep(32.0, 88.0, dist);
	air += mix(vec3(1.0, 0.86, 0.68), uLow, 0.45) * moonGlow * 0.34;
	return mix(color, air, clamp(fog * keep, 0.0, 0.94));
}
`;

const SHADOW = `
float shadowAt(vec3 p) {
	vec3 s = (uShadowView * vec4(p, 1.0)).xyz * 0.5 + 0.5;
	if (any(lessThan(s, vec3(0.0))) || any(greaterThan(s, vec3(1.0)))) return 1.0;
	float sum = 0.0;
	for (int i = 0; i < 4; i++) {
		vec2 step_ = vec2(i & 1, i >> 1) - 0.5;
		sum += texture(uShadow, vec3(s.xy + step_ * vec2(1.7 / 1024.0, 1.7 / 2048.0), s.z - 0.0016));
	}
	return sum * 0.25;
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
	float wall = smoothstep(0.75, 0.25, abs(up - 0.12));
	vec3 neon = mix(uSignA, uSignB, step(0.0, sin(d.y * 9.0 + d.x * 4.0)));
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
	float cut = smoothstep(0.05, 0.0, into) + smoothstep(0.96, 1.0, into);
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
		c = mix(c, light, smoothstep(0.06, -0.02, paw(p / 1.25 / beat)));
	} else if (which == 1) {
		vec2 q = p - vec2(0, -0.35);
		float lift = 0.5 + 0.5 * sin(uTime * 1.4);
		float strands = smoothstep(0.35, 0.75, sin(q.x * 34.0 + 2.0 * sin(q.y * 4.0 + uTime * 1.4)));
		c = mix(c, warm * 1.1, strands * step(abs(q.x), 0.30) * step(-0.1, q.y) * step(q.y, 0.55 + 0.45 * lift));
		c = mix(c, warm * 0.55, step(abs(q.y - 0.62 - 0.45 * lift - q.x * 0.22), 0.035) * step(-0.45, q.x));
		c = mix(c, light, step(length(q / vec2(0.80, 0.78)), 1.0) * step(q.y, 0.0));
		c = mix(c, a * 0.6, smoothstep(0.03, 0.0, abs(q.y + 0.20 + 0.05 * sin(q.x * 18.0))) * step(abs(q.x), 0.70));
		float steam = smoothstep(0.10, 0.0, abs(abs(q.x) - 0.52 + 0.10 * sin(q.y * 5.0 - uTime * 2.0)));
		c += light * steam * smoothstep(0.1, 0.4, q.y) * smoothstep(1.7, 0.6, q.y) * 0.35;
	} else if (which == 2) {
		vec2 q = p - vec2(0, -0.10);
		float half_ = 0.44 + 0.10 * q.y;
		float cup = step(abs(q.x), half_) * step(abs(q.y), 0.95);
		c = mix(c, mix(warm * 0.75, light, smoothstep(-0.3, 0.8, q.y + 0.06 * sin(q.x * 9.0 + uTime * 2.0))), cup);
		vec2 cell = vec2(q.x * 4.5, q.y * 4.5 + uTime * 0.5), id = floor(cell);
		float pearl = length(fract(cell) - 0.5 - 0.18 * sin(id * 7.0 + uTime));
		c = mix(c, vec3(0.05, 0.02, 0.06), smoothstep(0.34, 0.28, pearl) * cup * step(q.y, -0.10));
		c = mix(c, b, step(abs(q.x - 0.10 - (q.y - 0.95) * 0.18), 0.06) * step(0.95, q.y) * step(q.y, 1.65));
		c = mix(c, light, step(abs(q.y - 0.98), 0.05) * step(abs(q.x), 0.62));
	} else {
		float column = floor((at.x) * 9.0);
		float high = 0.30 + 0.22 * sin(uTime * 2.1 + column * 1.7) + 0.16 * sin(uTime * 3.3 + column * 2.9);
		float bar = step(0.18, fract(at.x * 9.0)) * step(at.y, high) * step(0.25, fract(at.y * 24.0));
		c = mix(c, mix(a, light, at.y / 0.6), bar);
		c = mix(c, light, smoothstep(0.05, -0.02, paw((p - vec2(0, 1.15)) / 0.7)));
	}
	float way = fract(at.x * 3.0 - abs(at.y - 0.045) * 8.0 - uTime * 0.5);
	if (at.y < 0.09) c = mix(b * 0.25, light, step(0.55, way) * 0.8);
	// Lamps in rows, as long as they are large enough to be seen, and a band that wanders down.
	vec2 dots = at * vec2(48.0, 112.0);
	float near = smoothstep(0.7, 0.25, fwidth(dots.y));
	vec2 f = abs(fract(dots) - 0.5);
	c *= mix(0.80, 1.15 * smoothstep(0.52, 0.34, max(f.x, f.y)), near);
	return c * (0.92 + 0.16 * smoothstep(0.12, 0.0, abs(fract(at.y + uTime * 0.13) - 0.5)));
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
out vec3 vAt; out vec3 vNormal; out vec2 vUv; flat out vec4 vLook; flat out vec4 vTintA; flat out vec4 vTintB;
void main() {
	vec4 p = vec4(blown(position), 1.0);
	vPart = part; vOnPart = part.yz / 255.0;
	vHouse = fract(sin(floor((row1.w + uDistance) / 10.0 + 0.5) * 12.99 + sign(row0.w) * 4.1) * 437.58);
	vAt = vec3(dot(row0, p), dot(row1, p), dot(row2, p));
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
	float crisp = smoothstep(0.085, 0.018, length(px) + length(py)) * smoothstep(1e-5, 2e-4, abs(det));
	vec3 grad = (r1 * dFdx(lum) + r2 * dFdy(lum)) / (abs(det) + 1e-5) * sign(det);
	float mag = length(grad);
	grad *= min(mag, 1.8) / max(mag, 1e-5);
	return normalize(n - grad * (strength * crisp));
}
// Adds rain-damp wall bases, downward runoff streaks, micro-bump, elongated sign reflections, glass parallax and warmer interiors for shops.
void shadeShopSurface(vec3 at, vec3 toEye, float power, float metal, vec3 baked, vec3 tintA, vec3 tintB, inout vec3 n, inout vec3 albedo, inout float rough, out vec3 light, out vec3 extraSpec) {
	extraSpec = vec3(0.0);
	float mainPass = step(0.0, uMirror);
	float nearShop = smoothstep(32.0, 9.0, length(uEye - at)) * mainPass;
	float wy = at.y + uDistance;
	float vert = smoothstep(0.62, 0.15, abs(n.z));
	bool isGlass = power <= 0.0 && rough < 0.16 && metal < 0.1 && vert > 0.5;
	// Push subtle micro-relief into bricks, plaster, tiles and wood, leaving smooth glass and lit signs flat.
	vec3 rugged = shopBump(n, at, dot(albedo, vec3(0.299, 0.587, 0.114)), mix(0.09, 0.17, smoothstep(0.20, 0.65, rough)) * nearShop);
	if (power <= 0.0 && !isGlass && nearShop > 0.01) n = rugged;
	// Rain splash darkens and polishes the wall foot while slow water streaks trickle down vertical facades.
	float splashH = 1.05 + 0.24 * sin(wy * 1.7 + at.x * 0.9) + 0.14 * sin(wy * 4.3);
	float damp = smoothstep(splashH, 0.18, at.z) * vert;
	float flow = 0.5 + 0.5 * sin(at.z * 3.8 + uTime * 2.4 + sin(wy * 5.2) * 3.1);
	float runoff = smoothstep(0.60, 0.96, 0.5 + 0.5 * sin(wy * 9.0 + sin(wy * 2.7) * 2.0)) * (0.45 + 0.55 * flow * mainPass) * smoothstep(4.4, 0.6, at.z) * vert;
	if (power <= 0.0 && !isGlass) {
		albedo *= 1.0 - damp * 0.22 * (1.0 - metal);
		rough = mix(rough, min(rough, 0.18), clamp(damp * 0.78 + runoff * 0.30, 0.0, 0.88));
	}
	// Warm interior bounce lights shelves and counters while staying dimmer than road hazards and snack boxes.
	float groundLift = smoothstep(4.8, 0.5, at.z);
	vec3 bounce = groundLift > 0.01 ? streetLight(at.xy, 2.5) : vec3(0.0);
	light = baked.r * tintA * 1.15 + baked.g * tintB * 1.15 + baked.b * uSlots[3] * 2.25;
	light += uSlots[3] * smoothstep(0.02, 0.22, baked.b) * 0.15 + bounce * (0.36 * groundLift);
	light += uAmbient * (mix(0.56, 0.68, groundLift) + 0.44 * n.z) + uSky * 0.35 * max(n.z, 0.0);
	float fShop = max(dot(n, toEye), 0.0);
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
		float shelf = smoothstep(0.07, 0.0, abs(fract(inside.z * 1.35) - 0.5) - 0.04);
		float litRoom = smoothstep(0.14, 0.70, dot(albedo, vec3(0.3, 0.5, 0.2)) + baked.b * 0.45);
		float glassBand = smoothstep(0.12, 0.0, abs(fract(iy * 0.45 + inside.z * 0.65) - 0.5) - 0.02) * nearShop;
		extraSpec += uSlots[3] * (0.12 + 0.10 * (1.0 - shelf)) * (0.72 + 0.28 * sin(iy * 2.2)) * litRoom * nearShop;
		extraSpec += (uSky * 0.45 + uHaze * 0.35) * (0.14 + 0.22 * pow(1.0 - fGlass, 3.0) + 0.12 * glassBand);
	}
}
void main() {
	float passed = abs(vAt.x - uPupX) < uReach ? smoothstep(-1.3, -0.2, vAt.y) : 1.0;
	float keep = min(passed, smoothstep(0.6, 1.7, distance(uEye, vAt)));
	// Houses stay whole, but for what hangs between the camera and him while the owls carry him past the street lamps.
	if (uIsShop > 0.5) keep = uAloft > 0.5 && abs(vAt.x - uPupX) < 2.6 && vAt.z > 2.5 ? smoothstep(-0.1, 0.9, vAt.y) : 1.0;
	if (keep < 0.99 && keep < 0.01 + fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(0.0671, 0.00584))))) discard;
	vec3 n = normalize(vNormal);
	vec3 albedo = texture(uColor, vUv).rgb;
	vec3 baked = texture(uBaked, vUv).rgb; baked *= baked * 3.0;
	// A rush order is the same box in blue: its second tint has a negative share.
	bool rush = vTintB.a < 0.0;
	if (rush) albedo = albedo.bgr * vec3(0.22, 0.48, 1.1);
	int slot = int(vLook.x + 0.5);
	vec3 slotColor = slot == 1 ? vTintA.rgb : slot == 2 || rush ? vTintB.rgb : uSlots[slot];
	// Coloured glass in the shops' signs, so that they stay coloured where they are brightest.
	if (uIsShop > 0.5 && slot < 3) slotColor = max(mix(vec3(dot(slotColor, vec3(0.3, 0.5, 0.2))), slotColor, 1.45), 0.0);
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
		float near = smoothstep(16.0, 5.0, length(uEye - vAt)) * step(0.0, uMirror);
		if (power <= 0.0 && near > 0.01) {
			float grain = dot(albedo, vec3(0.299, 0.587, 0.114));
			float wet = smoothstep(0.35, 0.95, n.z);
			n = shopBump(n, vAt, grain, mix(0.05, 0.13, smoothstep(0.15, 0.5, rough)) * near);
			rough = clamp(rough + (0.35 - grain) * 0.10 * near, 0.04, 1.0) * (1.0 - 0.40 * wet * near);
			albedo *= 1.0 - 0.28 * near * smoothstep(0.30, 0.0, vAt.z);
		}
		vec3 side = streetLight(vAt.xy + n.xy * vec2(2.6, 3.0), 3.0);
		// What glows on it from afar would wash out its paint from near.
		float held = 1.0 - 0.30 * near;
		light = baked.r * mix(slotColor, vec3(dot(slotColor, vec3(0.34))), 0.25) * 1.0 + baked.g * uSlots[4] * 1.2 + side * 1.7;
		light += uAmbient * (0.9 + 0.5 * n.z);
		light += uKey * max(dot(n, uKeyFrom), 0.0) * shadowAt(vAt);
		light *= held;
	}
	float facing = max(dot(n, toEye), 0.0);
	vec3 lit = albedo * light * (1.0 - 0.6 * metal);
	float edge = 0.04 + 0.96 * pow(1.0 - facing, 5.0);
	vec3 shine = around(reflect(-toEye, n)) * mix(vec3(edge), albedo, metal);
	lit += shine * (1.0 - rough) * (1.0 - rough) * (uIsShop > 0.5 ? 0.68 : 0.9) + shopSpec;
	if (power > 0.0) {
		bool tube = rough > 0.25 && rough < 0.32 && dot(albedo, vec3(1)) > 2.6;
		float hot = slot == 5 || slot == 8 ? 0.10 : uIsShop > 0.5 ? 0.26 : 0.42;
		vec3 core = mix(slotColor, vec3(dot(slotColor, vec3(0.34))) + 0.45, tube ? smoothstep(0.45, 1.0, facing) * hot : 0.08);
		lit = albedo * core * power * (tube ? 2.3 : slot == 6 ? 1.1 : 1.6) * uGlow * vTintA.a + lit * 0.2;
	}
	if (vPart.x == 5.0) lit = advert(vOnPart, fract(phase + floor(vHouse * 4.0) * 0.25 + vHouse * 0.05), vTintA.rgb, vTintB.rgb) * 3.4 * uGlow;
	if (vPart.x == 9.0) lit = ticker(vOnPart, phase, vTintB.rgb, vTintA.rgb) * uGlow;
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
	float edge = pow(1.0 - facing, 2.2);
	float lines = 0.62 + 0.38 * sin(vAt.z * 58.0 - uTime * 5.0);
	float band = smoothstep(0.10, 0.0, abs(fract(vAt.z * 0.22 - uTime * 0.16 + vHouse) - 0.5));
	vec3 light = mix(vTintA.rgb, vTintB.rgb, smoothstep(4.5, 7.2, vAt.z));
	float far = smoothstep(75.0, 40.0, vAt.y) * smoothstep(3.0, 9.0, vAt.y);
	color = vec4(light * (0.42 + 4.4 * edge + 1.4 * band) * mix(1.0, lines, smoothstep(60.0, 15.0, vAt.y)) * far * vTintA.a * (1.0 - uDusk), 1.0);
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
	vec3 skin = texture(uSkin, vUv).rgb;
	vec3 n = normalize(vNormal);
	vec3 toEye = normalize(uEye - vAt);
	if (uFurry > 0.5) {
		if (vFur < 0.003) discard;
		vec2 cell = vUv * uStrands;
		vec2 id = floor(cell);
		float grown = 0.35 + 0.65 * hash(id);
		float away = length(fract(cell) - 0.5 - (vec2(hash(id + 7.0), hash(id + 13.0)) - 0.5) * 0.45);
		if (vHigh > grown || away > 0.62 * (1.0 - vHigh / grown * 0.75)) discard;
		skin *= mix(0.62, 1.16, vHigh) * (0.88 + 0.24 * hash(id + 3.0));
	}
	vec3 surface = texture(uSurface, vUv).rgb;
	vec3 relief = texture(uRelief, vUv).rgb;
	float glow = relief.b;
	if (uFurry < 0.5) {
		vec3 px = dFdx(vAt), py = dFdy(vAt);
		vec2 ux = dFdx(vUv), uy = dFdy(vUv);
		vec3 a = cross(py, n), b = cross(n, px);
		vec3 t = a * ux.x + b * uy.x, s = a * ux.y + b * uy.y;
		float size = inversesqrt(max(dot(t, t), dot(s, s)) + 1e-20);
		vec2 tilt = relief.xy * 2.0 - 1.0;
		n = normalize(mat3(t * size, s * size, n) * vec3(tilt * 1.1, sqrt(max(1.0 - dot(tilt, tilt), 0.05))));
	}
	float ao = surface.r, rough = surface.g, metal = surface.b;
	vec3 here = streetLight(vAt.xy, 4.0);
	vec3 left = streetLight(vec2(-4.6, vAt.y + n.y * 2.0), 3.0), right = streetLight(vec2(4.6, vAt.y + n.y * 2.0), 3.0);
	float l = clamp(0.35 - n.x * 0.75, 0.0, 1.0), r = clamp(0.35 + n.x * 0.75, 0.0, 1.0);
	vec3 light = (left * l * l + right * r * r) * 0.95 + here * clamp(0.45 - 0.55 * n.z, 0.0, 1.0) * 0.5;
	light += uAmbient * (1.35 + 0.65 * n.z);
	light *= mix(0.35, 1.0, ao);
	float wrap = uFurry > 0.5 || vFur > 0.003 ? 0.35 : 0.12;
	float key = max((dot(n, uKeyFrom) + wrap) / (1.0 + wrap), 0.0) * shadowAt(vAt + n * 0.03);
	light += uKey * key * mix(0.55, 1.0, ao);
	vec3 lit = skin * light * (1.0 - 0.75 * metal);
	float facing = max(dot(n, toEye), 0.0);
	vec3 edge = mix(vec3(0.04), skin, metal);
	edge += (1.0 - edge) * pow(1.0 - facing, 5.0) * (1.0 - rough);
	lit += around(reflect(-toEye, n)) * edge * (1.0 - rough) * 1.3 * mix(0.5, 1.0, ao);
	vec3 half_ = normalize(toEye + uKeyFrom);
	float tight = exp2(10.0 * (1.0 - rough) + 1.0);
	lit += uKey * pow(max(dot(n, half_), 0.0), tight) * (tight + 8.0) * 0.012 * (1.0 - rough * 0.7) * key;
	float rim = pow(1.0 - facing, 3.0) * smoothstep(-0.4, 0.5, n.z + 0.2);
	lit += (uRim * 0.55 + (left * r + right * l) * 0.25) * rim * (uFurry > 0.5 ? skin * 1.5 + 0.1 : skin * 0.8 + 0.12) * mix(0.4, 1.0, ao);
	lit += skin * glow * 2.6;
	lit = mix(lit, (uFlash < 0.0 ? vec3(0.8, 1.7, 2.4) : vec3(2.2, 0.35, 0.5)) * (0.35 + skin), abs(uFlash));
	color = vec4(fogged(lit, vAt, 1.0), 1.0);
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
		color = vec4((pool.r * vTintA.rgb * vTintA.a + pool.g * vTintB.rgb + pool.b * uWarm) * 3.6, 1.0);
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
float band(float x, float at, float half_, float soft) { return smoothstep(half_ + soft, half_, abs(x - at)); }
// Single-cell expanding ring wave for light raindrop ripples inside close wet puddles.
vec2 rainRipple(vec2 p, float t) {
	vec2 cell = floor(p), f = fract(p) - 0.5;
	float h = hash(cell);
	vec2 d = f - (vec2(fract(h * 17.3), fract(h * 31.7)) - 0.5) * 0.5;
	float r = length(d) + 1e-4;
	float age = fract(t * (0.95 + 0.3 * h) + h);
	float ring = r - age * 0.36;
	float env = 1.0 / (1.0 + ring * ring * 260.0) * (1.0 - age) * smoothstep(0.0, 0.10, age);
	return (d / r) * sin(ring * 50.0) * env;
}
void main() {
	float y = vAt.y + uDistance;
	float x = vAt.x, ax = abs(x);
	bool walk = ax > 3.84;
	float soft = fwidth(x) * 0.8 + 0.004, softY = fwidth(y) + 0.01;
	float distFade = smoothstep(46.0, 11.0, vClip.w);
	float detailAA = smoothstep(0.085, 0.016, soft) * distFade;
	vec2 at = vec2(x, y) / 8.0;
	vec4 relief = texture(uRoadRelief, at);
	float puddle = clamp(max(textureLod(uRoadRelief, at, 4.5).z, textureLod(uRoadRelief, at * 0.37 + 0.31, 4.0).z * 0.85), 0.0, 1.0);
	puddle = smoothstep(0.12, 0.88, puddle + (noise(vec2(x, y) * 7.0) - 0.5) * 0.18);
	vec3 albedo = texture(uRoadColor, at).rgb * 0.62;
	vec2 slope = (relief.xy * 2.0 - 1.0);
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
		float edgeBevel = smoothstep(0.06, 0.005, min(g.x, g.y)) * detailAA;
		slope = slope * 0.58 + slabTilt + (f - 0.5) * 0.14 * edgeBevel;
		float walkPool = smoothstep(0.42, 0.82, puddle + (tileTone - 0.5) * 0.25);
		puddle = mix(puddle * 0.52, 0.82, walkPool * 0.65) * joint;
		// Muted tactile guide strip running parallel to the curb with raised longitudinal ribs.
		float guideMask = band(ax, 4.29, 0.145, soft);
		if (guideMask > 0.001) {
			float guideJoint = smoothstep(0.004, 0.018 + softY, abs(fract(y / 0.32) - 0.5) * 0.32);
			float ribPhase = (ax - 4.145) / 0.0725;
			float rib = smoothstep(0.32 + soft * 6.0, 0.16, abs(fract(ribPhase) - 0.5)) * detailAA;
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
			float lidMask = smoothstep(0.38, 0.36 - soft, wd);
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
				float leaf = smoothstep(0.042 + soft, 0.024, length(vec2(rl.x, rl.y * 2.1))) * detailAA;
				vec3 leafCol = mix(vec3(0.24, 0.20, 0.12), vec3(0.32, 0.21, 0.11), fract(lh * 13.7));
				albedo = mix(albedo, leafCol, leaf * 0.85);
				puddle *= 1.0 - leaf * 0.45;
			}
		}
		// Weathered granite curbstone with block joints, chipped lip and damp rainwater grime.
		if (ax < 4.02) {
			float curbJoint = smoothstep(0.0, 0.026 + softY, abs(fract(y / 1.25) - 0.5) * 1.25);
			float wear = noise(vec2(y * 7.0, ax * 28.0));
			float grimeBand = smoothstep(3.96, 3.84, ax) * 0.26 + smoothstep(3.95, 4.02, ax) * 0.18;
			albedo = vec3(0.35, 0.33, 0.40) * (0.76 + 0.38 * wear) * (0.52 + 0.48 * curbJoint) * (1.0 - grimeBand);
			slope += vec2((wear - 0.5) * 0.24, (1.0 - curbJoint) * 0.18) * distFade;
			puddle = 0.16 + grimeBand * 0.7;
		}
	} else {
		// Faint twin tire tracks down each of the three driving lanes without darkening the road.
		float laneOff = abs(x - clamp(floor(x / 2.3 + 0.5), -1.0, 1.0) * 2.3);
		float tracks = smoothstep(0.27, 0.05, abs(laneOff - 0.44));
		albedo *= 1.0 - 0.065 * tracks;
		puddle = clamp(puddle + 0.11 * tracks, 0.0, 1.0);
		// Sparse, low-contrast asphalt repair patches with slightly glossier tar seams.
		float pIdx = floor(y / 23.0);
		float ph = hash(vec2(pIdx, 9.0));
		if (ph > 0.48) {
			float px = (hash(vec2(pIdx, 17.0)) - 0.5) * 4.4;
			vec2 pd = abs(vec2(x - px, mod(y, 23.0) - 11.5)) - vec2(0.55 + 0.35 * ph, 1.05 + 0.7 * fract(ph * 7.0));
			float patchD = max(pd.x, pd.y);
			float inPatch = smoothstep(0.04 + soft, -0.02, patchD);
			float tarSeam = smoothstep(0.05 + soft, 0.01, abs(patchD)) * distFade;
			albedo *= 1.0 - inPatch * 0.11 - tarSeam * 0.16;
			puddle = max(puddle, tarSeam * 0.58);
		}
		// Road markings and lane studs stay sharp and bright over the asphalt wear.
		float worn = 0.55 + 0.45 * smoothstep(0.35, 0.6, noise(vec2(x * 9.0, y * 4.0)) * 0.6 + relief.x * 0.5);
		float dash = band(ax, 1.15, 0.055, soft) * smoothstep(0.0, softY, 1.55 - abs(mod(y, 6.0) - 3.0));
		float rim = band(ax, 3.55, 0.04, soft);
		albedo = mix(albedo, vec3(0.85), (dash + rim * 0.7) * worn);
		glow += uLine * dash * worn * 0.62;
		float stud = band(ax, 1.15, 0.05, soft) * smoothstep(softY, 0.0, abs(mod(y + 1.0, 6.0) - 3.0 - 2.55) - 0.10);
		// Gentle forward-flowing light wave along the lane studs to reinforce forward speed (< 1.1 Hz).
		float studFlow = 0.88 + 0.18 * (0.5 + 0.5 * sin(y * 0.42 - uTime * 6.2));
		glow += (x < 0.0 ? uEdgeA : uEdgeB) * stud * 0.9 * studFlow;
		puddle *= 1.0 - 0.5 * dash;
		// Wet curb gutter strip and recessed iron storm-drain grates outside the edge line.
		float gutter = smoothstep(3.52, 3.83, ax);
		albedo *= 1.0 - gutter * 0.20;
		puddle = max(puddle, gutter * 0.74);
		if (ax > 3.57) {
			float drainY = mod(y + (x < 0.0 ? 3.5 : 10.5), 14.0) - 7.0;
			vec2 gd = abs(vec2(ax - 3.71, drainY)) - vec2(0.11, 0.30);
			float inDrain = smoothstep(0.015 + soft, -0.005, max(gd.x, gd.y));
			if (inDrain > 0.001) {
				float bars = smoothstep(-0.1, 0.25, sin(drainY * 62.0)) * detailAA;
				float frame = smoothstep(0.025, 0.005, abs(max(gd.x, gd.y)));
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
	// Very light raindrop ripples inside close wet puddles, skipped in the mirror pass.
	float rippleFade = smoothstep(20.0, 5.5, vClip.w) * smoothstep(0.35, 0.72, puddle) * detailAA * step(0.0, uMirror);
	if (rippleFade > 0.01) slope += rainRipple(vec2(x, y) * 2.0, uTime) * (0.16 * rippleFade);
	vec3 n = normalize(vNormal + (vNormal.z > 0.5 ? vec3(-slope * mix(0.9, 0.25, puddle), 0.0) : vec3(0)));
	vec3 toEye = normalize(uEye - vAt);
	float shadow = shadowAt(vAt);
	vec3 street = calm(streetLight(vAt.xy, 0.0));
	float dry = 1.0 - 0.45 * puddle;
	vec3 light = street * 1.25 + uAmbient * 1.1 + uKey * max(dot(n, uKeyFrom), 0.0) * 0.55 * shadow;
	light *= mix(0.55, 1.0, shadow);
	vec3 lit = albedo * light * dry;
	vec2 screen = vClip.xy / vClip.w * 0.5 + 0.5;
	float near = 1.0 / (1.0 + vClip.w * 0.09);
	// Slow shimmer on wet pavement neon reflections (< 1 Hz).
	vec2 wobble = vec2(sin(y * 1.3 - uTime * 2.1 + x * 0.9), cos(y * 0.9 - uTime * 1.6)) * (0.0055 * near * puddle * step(0.0, uMirror));
	vec2 shake_ = slope * vec2(0.10, 0.16) * near * mix(1.0, 0.35, puddle) + wobble;
	float blur = mix(3.1, 0.5, smoothstep(0.1, 0.75, puddle)) + (walk ? 0.6 : 0.0);
	vec3 seen = vec3(0);
	for (int i = 0; i < 4; i++) {
		float t = (float(i) - 1.5) * 0.035 * (blur / 3.1);
		seen += textureLod(uReflection, screen + shake_ + vec2(0.0, t), blur).rgb;
	}
	seen *= 0.25;
	float facing = max(dot(n, toEye), 0.0);
	float mirror = mix(0.26, 0.72, puddle) * (0.32 + 0.68 * pow(1.0 - facing, 2.2));
	mirror *= 1.0 - 0.55 * uCalm;
	if (walk) mirror *= 0.7;
	if (vNormal.z < 0.5) mirror = 0.0;
	lit = mix(lit, seen * vec3(0.96, 0.97, 1.05), mirror) + seen * mirror * 0.25;
	if (vNormal.z < 0.5) {
		vec3 tube = x < 0.0 ? uEdgeA : uEdgeB;
		// Subtle forward-flowing chase along the curb neon tube (< 1.1 Hz).
		float curbFlow = 0.88 + 0.20 * (0.5 + 0.5 * sin(y * 0.48 - uTime * 6.8));
		lit += mix(tube, vec3(1), 0.25) * smoothstep(0.052, 0.03, abs(vAt.z - 0.088)) * 2.8 * curbFlow;
	}
	lit += glow;
	// The three lanes keep their light.
	lit = fogged(lit, vAt, 1.0);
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
// Impact bowls catch light on the rim opposite the shadowed inner slope.
float crater(vec2 delta, float radius) {
	vec2 p = delta / radius;
	float r = length(p);
	float sun = clamp(dot(p, vec2(0.52, 0.83)), -1.0, 1.0);
	float rim = 1.0 - smoothstep(0.0, 0.31, abs(r - 1.0));
	float bowl = 1.0 - smoothstep(0.6, 1.0, r);
	return rim * (0.13 + sun * 0.15) - bowl * (0.10 + sun * 0.27);
}
vec3 lunar(vec2 p, float r) {
	float z = sqrt(max(0.0, 1.0 - r * r));
	vec2 rock = p * (1.0 + 0.32 * (1.0 - z));
	float fine = 0.64 * noise(rock * 13.0 + 7.9) + 0.36 * noise(rock * 34.0);
	float basin = strata(rock * 3.7 + 2.3) + 0.25 * (fine - 0.5);
	float sea = smoothstep(0.48, 0.66, basin);
	float relief = crater(p - vec2(0.31, 0.37), 0.105) + crater(p - vec2(0.46, 0.45), 0.048);
	relief += crater(p - vec2(-0.49, 0.28), 0.078) + crater(p - vec2(-0.23, 0.71), 0.065);
	relief += crater(p - vec2(0.18, -0.27), 0.13) + crater(p - vec2(-0.59, 0.18), 0.038);
	float albedo = 0.91 - 0.37 * sea + 0.33 * (fine - 0.5) + relief;
	vec3 stone = mix(vec3(1.0, 0.87, 0.79), uKey, 0.32);
	return stone * albedo * (0.52 + 0.53 * z + 0.12 * p.y) + uHaze * 0.15;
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
	float body = step(f, 1.0) * step(a.y, roof);
	float mast = step(0.72, style) * step(abs(x + 0.06) * pitch, 0.00095) * step(a.y, h + pitch * 0.79);
	// Split each rooftop at a vertical corner. Distant floors merge into the haze.
	float side = smoothstep(-0.025, 0.025, x - 0.26 * (lot - 0.5));
	float depth = 1.0 - smoothstep(0.025, 0.18, a.y);
	float face = mix(0.60, 1.21, side) * (0.91 + 0.18 * lot);
	float cap = step(abs(x + 0.10), 0.083) * step(a.y, h + pitch * 0.44) * step(0.68, style);
	float mask = max(body, max(cap, mast));
	float light = 0.0;
	float deck = 0.0;
	if (k > 0.5 && body > 0.0 && a.y < h - 0.0015) {
		vec2 grid = vec2((x + 0.5) * (5.0 + floor(style * 3.0)), a.y * (166.0 - 36.0 * k));
		vec2 footprint = pixel * vec2(8.0 / pitch, 166.0 - 36.0 * k);
		vec2 cell = floor(grid);
		vec2 center = abs(fract(grid) - 0.5);
		float flatLight = hash(vec2(floor(cell.x * 0.5), cell.y) + key * 23.0);
		float lit = smoothstep(0.54, 0.74, flatLight);
		vec2 size = vec2(0.24 + 0.12 * style, 0.26);
		vec2 panes = 1.0 - smoothstep(size - footprint * 0.51, size + footprint * 0.51, center);
		float resolve = 1.0 - smoothstep(0.31, 0.64, max(footprint.x, footprint.y));
		light = lit * panes.x * panes.y * resolve;
		deck = smoothstep(0.29, 0.48, center.y) * resolve;
	}
	vec3 wall = mix(uHaze, uMiddle, 0.18 + 0.26 * k) * (1.05 - 0.30 * k) * face;
	wall *= 1.0 - 0.16 * deck;
	wall += uLow * (0.18 + depth * 0.27) + uKey * (0.081 - 0.035 * k);
	wall += mix(uKey, uSignB, lot * 0.62) * light * (0.19 + 0.145 * k);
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
vec3 rail(vec3 sky, vec2 a) {
	float y = a.y - 0.093;
	if (y < -0.04 || y > 0.024) return sky;
	float post = abs(fract(a.x * 7.0 + 0.5) - 0.5);
	float track = max(step(abs(y), 0.0019), step(y, 0.0) * step(0.481, post + max(y + 0.014, 0.0) * 2.0));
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
	vec2 s = a * 90.0; vec2 id = floor(s);
	float star = (1.0 - smoothstep(0.0, 0.10, length(fract(s) - 0.5 - (vec2(hash(id), hash(id + 9.0)) - 0.5) * 0.7))) * step(0.93, hash(id + 4.0));
	color.rgb += star * (0.4 + 0.6 * sin(uTime * 2.0 + hash(id) * 40.0)) * smoothstep(0.1, 0.4, up) * 0.9;
	vec3 side = normalize(cross(uMoon, vec3(0, 0, 1))), over = cross(side, uMoon);
	vec2 m = vec2(dot(d, side), dot(d, over)) / uMoonSize * step(0.0, dot(d, uMoon));
	if (dot(d, uMoon) < 0.0) m = vec2(9.0);
	float r = length(m);
	float pixel = max(fwidth(r), 0.004);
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
	float footprint = max(0.0001, max(fwidth(a.x), fwidth(a.y)));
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
		float bridge = step(pier, 0.012) * step(up, 0.169);
		bridge = max(bridge, step(span, 0.31) * step(abs(up - cable), 0.0012));
		float hanger = step(0.90, fract(span * 35.0)) * step(span, 0.31) * step(up, cable) * step(0.094, up);
		color.rgb = mix(color.rgb, uMiddle * 0.65, max(bridge, hanger * 0.62) * port * 0.88);
	}
	if (abs(up - 0.158) < 0.01) color.rgb = traffic(color.rgb, a, 0.158, -0.041, 0.52);
	if (abs(up - 0.128) < 0.012) color.rgb = traffic(color.rgb, a, 0.128, 0.064, 0.82);
	if (abs(up - 0.201) < 0.026) {
		vec2 flyby = vec2(a.x + (mod(uTime + 4.0, 13.0) - 6.5) * 0.32, up);
		if (abs(flyby.x) < 0.07) color.rgb = traffic(color.rgb, flyby + vec2(0.165, 0.0), 0.201, 0.0, 1.5);
	}
	color.rgb = rail(color.rgb, a);
	color.rgb = dusk(mix(color.rgb, uHaze * 1.35, 1.0 - smoothstep(-0.01, 0.089, up)));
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
	float scan = 1.0 - 0.18 * step(0.84, max(fract(grid.x), fract(grid.y))) * (1.0 - smoothstep(0.4, 1.0, vAt.y / 100.0));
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
	vec3 wall = mix(uHaze * 0.31, uAmbient * 0.68, 0.44) * (0.75 + 0.3 * vSeed);
	wall *= side ? 0.66 : 1.19;
	vec3 lit = wall;
	if (vNormal.z > 0.5) {
		lit = wall * 1.28;
	} else if (vPart > 0.5) {
		// Louvred plant rooms, radio masts and banded water tanks.
		if (vPart > 4.5) lit = wall * 1.42;\n\t\telse if (vPart > 3.5) {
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
		vec2 blur = vec2(0.30, 0.17) * aa;
		vec2 opening = 1.0 - smoothstep(-blur, blur, edge);
		float pane = opening.x * opening.y * step(0.72, cap);
		vec3 lamp = mix(uKey * vec3(0.79, 0.64, 0.49), mix(uKey, vTint.rgb, 0.45), step(0.44, floorLight));
		lit *= 1.0 - 0.32 * step(f.y, 0.12);
		pane *= 1.0 - smoothstep(0.38, 0.92, aa);
		lit = mix(lit, wall * 0.39 + lamp * on * (0.22 + 0.37 * home) * (0.64 + 0.43 * f.y), pane);
		// A balcony casts a shadow below its slab. Fade the railings before they become specks.
		if (office < 0.5 && close > 0.0 && cap > 0.9) {
			float rail = step(0.31, f.y) * step(f.y, 0.36);
			float slab = step(0.10, f.y) * step(f.y, 0.18);
			lit = mix(lit, wall * (1.42 + 0.46 * slab), close * max(rail, slab));
			lit *= 1.0 - close * 0.50 * step(f.y, 0.10);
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
	float ridge = 1.0 - smoothstep(0.02, 0.21 + aa, across);
	float trim = 1.0 - smoothstep(0.06, 0.28 + aa, cap);
	float far = smoothstep(40.0, 205.0, vAt.y);
	float lightSide = 0.5 + dot(vNormal, vec3(-0.32, -0.20, 0.32));
	if (vPart < 0.5) {
		lit += mix(uHaze, uKey, 0.46) * (ridge * 0.16 + trim * 0.29) * lightSide;
		lit += mix(vTint.rgb, uLow, 0.61) * 0.14 * exp(-max(0.0, vAt.z - 8.0) * 0.13);
	}
	// Distance softens the contrast without washing out the entire facade.
	vec3 air = mix(uHaze, uMiddle, 0.28) * (0.50 + 0.49 * far);
	air += (uLow * 0.21 + uKey * 0.084) * (far + 0.24) * (0.64 + lightSide * 0.41);
	float fog = 1.0 - exp(-max(0.0, length(vAt.xy - uEye.xy) - 12.0) * 0.0087);
	if (vPart == 4.0) fog *= 0.69 + 0.31 * far;
	color = vec4(dusk(mix(calm(lit), air, fog)), 1.0);
}`;

export const SPRITE_VERTEX = `
${PLACE}
in vec4 row0; in vec4 row1; in vec4 tintA;
out vec2 vUv; out vec4 vTint; flat out float vKind; flat out float vParam;
void main() {
	vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
	vec3 at = bend(row0.xyz * vec3(1, 1, uMirror)), streak = row1.xyz * vec3(1, 1, uMirror);
	vec3 toEye = normalize(uEye - at);
	float size = row0.w;
	vUv = corner; vTint = tintA; vKind = row1.w; vParam = row1.z;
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
	} else {
		// Celebration shapes (kind >= 10) stay unstretched camera-facing billboards.
		vec3 aim = vKind > 9.5 ? vec3(0.0) : streak;
		vec3 along = length(aim) > 1e-4 ? normalize(aim - toEye * dot(aim, toEye) + 1e-5) : normalize(cross(toEye, vec3(1, 0, 0)));
		vec3 across = normalize(cross(along, toEye));
		p = at + across * corner.x * size + along * corner.y * size + aim * (corner.y * 0.5 + 0.5);
	}
	gl_Position = uView * vec4(p, 1.0);
	// Marks on the road are not above it: the wet road does not show them again.
	if (uMirror < 0.0 && vKind > 3.5 && vKind < 8.5) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`;

export const SPRITE_FRAGMENT = `
in vec2 vUv; in vec4 vTint; flat in float vKind; flat in float vParam;
out vec4 color;
void main() {
	float r = length(vUv);
	float a;
	if (vKind < 0.5) a = pow(max(1.0 - r, 0.0), 1.6);                                   // spark
	else if (vKind < 1.5) a = smoothstep(1.0, 0.0, r) * 0.5;                            // puff
	else if (vKind < 3.5) a = smoothstep(1.0, 0.0, abs(vUv.x)) * smoothstep(1.0, 0.2, abs(vUv.y)); // streak
	else if (vKind < 8.5) {
		// Painted on the road: arrows on, arrows back or a cross before a hazard; arrows to the left or right where he should throw.
		vec2 q = abs(vUv);
		float run = vUv.y + (vKind < 4.5 ? q.x : -q.x) * 0.55;
		float line = vKind > 5.5 ? abs(q.x - q.y) : abs(fract(run * 1.1 - uTime * (vKind < 4.5 ? 1.6 : -1.6)) - 0.5);
		if (vKind > 6.5) line = abs(fract(((vKind > 7.5 ? vUv.x : -vUv.x) + q.y * 0.55) * 1.1 - uTime * 1.6) - 0.5);
		a = smoothstep(0.2, 0.13, line) * smoothstep(1.0, 0.86, max(q.x, q.y));
	} else if (vKind < 9.5) {
		// Fine chamfered corner brackets matching the HUD; vParam=1 locks a crisp perimeter on the perfect beat.
		vec2 q = abs(vUv);
		float d = max(max(q.x, q.y) - 0.88, (q.x + q.y - 1.48) * 0.7071068);
		float fw = max(fwidth(d), 0.012);
		float core = smoothstep(mix(0.022, 0.03, vParam) + fw, 0.005, abs(d));
		float halo = exp(-abs(d) * 18.0) * mix(0.24, 0.34, vParam);
		float corners = smoothstep(0.32, 0.39, min(q.x, q.y));
		float mask = mix(corners, 0.48 + 0.52 * corners, vParam);
		a = (core + halo) * mask * smoothstep(1.0, 0.94, max(q.x, q.y));
	} else if (vKind < 10.5) {
		// Crescent moon for the moon-window stall.
		a = smoothstep(0.76, 0.62, r) * smoothstep(0.48, 0.64, length(vUv - vec2(0.28, 0.18)));
	} else if (vKind < 11.5) {
		// Four-point sparkle star for the moon window and pagoda chimes.
		vec2 q = abs(vUv);
		float flare = max(smoothstep(0.18, 0.0, q.x) * smoothstep(0.95, 0.05, q.y), smoothstep(0.18, 0.0, q.y) * smoothstep(0.95, 0.05, q.x));
		a = max(flare, smoothstep(0.36, 0.0, r));
	} else if (vKind < 12.5) {
		// Slender tilted leaf for the birdhouse stall.
		vec2 p = mat2(0.8, -0.6, 0.6, 0.8) * vUv;
		a = smoothstep(0.12, -0.08, length(vec2(p.x * 1.15, p.y * 2.1)) - 0.82) * (0.75 + 0.25 * smoothstep(0.12, 0.0, abs(p.y)));
	} else if (vKind < 13.5) {
		// Crisp square pixel block for the arcade cabinet.
		vec2 q = abs(vUv);
		a = smoothstep(0.76, 0.64, max(q.x, q.y));
	} else if (vKind < 14.5) {
		// Envelope with the dark fold of its flap, for the letterbox.
		vec2 q = abs(vUv);
		float body = smoothstep(0.82, 0.72, q.x) * smoothstep(0.58, 0.48, q.y);
		float flap = smoothstep(0.08, 0.02, abs(vUv.y + 0.08 - q.x * 0.75));
		a = body * (1.0 - 0.65 * flap);
	} else if (vKind < 15.5) {
		// Glossy boba pearl for the milk-tea stall.
		a = smoothstep(0.78, 0.60, r) * (0.55 + 0.45 * smoothstep(0.28, 0.05, length(vUv - vec2(-0.22, 0.24))));
	} else if (vKind < 16.5 && vParam < 0.5) {
		// Turbo smash target: four clean chamfered corners, the hazard's face left clear.
		vec2 q = abs(vUv);
		float d = max(max(q.x, q.y) - 0.88, (q.x + q.y - 1.6) * 0.7071068);
		float fw = max(fwidth(d), 0.011);
		a = (smoothstep(0.034 + fw, 0.012, abs(d)) + exp(-abs(d) * 20.0) * 0.22) * smoothstep(0.42, 0.46, min(q.x, q.y)) * smoothstep(1.0, 0.94, max(q.x, q.y));
	} else if (vKind < 16.5) {
		// Downward double neon chevron hovering above the next smashable hazard.
		float c1 = abs(vUv.y + 0.16 - abs(vUv.x) * 0.82);
		float c2 = abs(vUv.y - 0.34 - abs(vUv.x) * 0.82);
		float ch = min(c1, c2);
		float fw = max(fwidth(ch), 0.014);
		a = (smoothstep(0.055 + fw, 0.012, ch) + exp(-ch * 14.0) * 0.22) * smoothstep(0.78, 0.64, abs(vUv.x)) * smoothstep(0.95, 0.80, abs(vUv.y));
	} else if (vKind < 17.5) {
		// Soft curling steam and far horizontal mist bands tinted by nearby neon (vParam carries a per-wisp phase).
		float drift = vParam * 6.28318 + uTime * 0.9;
		vec2 w = vUv + vec2(sin(vUv.y * 2.8 + drift) * 0.14, cos(vUv.x * 2.4 - drift * 0.7) * 0.08);
		float core = 1.0 - smoothstep(0.0, 1.0, length(w * vec2(1.0, 1.15)));
		float wisp = 0.72 + 0.28 * sin(w.x * 4.2 + drift) * cos(w.y * 3.6 - drift * 0.6);
		a = core * core * wisp * 0.42;
	} else {
		// Faint downward volumetric light cone under street lamps and large storefront signs.
		float drop = clamp(0.5 - vUv.y * 0.5, 0.0, 1.0);
		float spread = 0.18 + drop * 0.76;
		float side = 1.0 - smoothstep(0.0, spread, abs(vUv.x));
		float topSoft = smoothstep(0.0, 0.14, drop);
		float tailFade = 1.0 - smoothstep(0.22, 1.0, drop);
		a = side * side * topSoft * tailFade * 0.36;
	}
	color = vec4(vTint.rgb * vTint.a * a, 0.0);
}`;

export const SHRINK_FRAGMENT = `
in vec2 vUv; out vec4 color;
vec3 take(vec2 o) { return min(texture(uPicture, vUv + o * uTexel).rgb, vec3(24.0)); }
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
in vec2 vUv; out vec4 color;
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
	float pull = uRush * smoothstep(0.32, 1.05, r) * 0.085 * smoothstep(0.85, 1.5, beside);
	vec3 sum = vec3(0);
	float split = 0.0011 * smoothstep(0.3, 1.0, r) * (1.0 + uRush * 2.0);
	if (pull > 0.001) {
		float jitter = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
		for (int i = 0; i < 7; i++) sum += texture(uPicture, vUv - out_ * pull * (float(i) + jitter) / 7.0).rgb;
		sum /= 7.0;
	} else sum = vec3(texture(uPicture, vUv + out_ * split).r, texture(uPicture, vUv).g, texture(uPicture, vUv - out_ * split).b);
	sum += texture(uBloom, vUv).rgb * 0.105;
	sum *= uBright * (1.0 - 0.3 * smoothstep(0.5, 1.3, r));
	vec3 c = film(sum);
	c = pow(c, vec3(1.0 / 2.2));
	// Anchor deep shadows gently so distant towers and wet asphalt stay rich instead of washed-out grey.
	float lum = dot(c, vec3(0.3, 0.55, 0.15));
	c *= 1.0 - 0.09 * (1.0 - smoothstep(0.04, 0.34, lum));
	c = mix(vec3(dot(c, vec3(0.3, 0.55, 0.15))), c, 1.12);
	c += uTint;
	c += (fract(sin(dot(gl_FragCoord.xy + uTime, vec2(41.3, 289.1))) * 29871.3) - 0.5) * 0.018;
	color = vec4(c, 1.0);
}`;
