// Every shader of the street. World axes: x right, y ahead, z up, in metres.

/** Every value a shader may be handed. */
export const UNIFORMS = `
uniform mat4 uView, uShadowView, uUnview;
uniform vec2 uBend, uTexel, uCenter;
uniform vec4 uKeep;
uniform float uMirror, uFogDepth, uIsShop, uGlow, uPupX, uReach, uShells, uFurry, uStrands, uFlash, uRound, uDistance, uTime, uSprint, uMoonSize, uFirst, uShare, uRush, uBright, uAspect, uDim, uCalm;
uniform vec3 uEye, uHaze, uAmbient, uSky, uKey, uKeyFrom, uSignA, uSignB, uSlots[9], uWind, uRim, uWarm, uLine, uEdgeA, uEdgeB, uMoon, uTop, uMiddle, uLow, uTint;
uniform sampler2D uStreet, uColor, uBaked, uSkin, uSurface, uRelief, uPool, uRoadColor, uRoadRelief, uReflection, uPicture, uBloom;
uniform sampler2DShadow uShadow;
uniform vec4 uBones[132];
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
	float far = max(length(at.xy - uEye.xy) - 14.0, 0.0);
	float fog = 1.0 - exp(-pow(far * uFogDepth, 1.35));
	vec3 haze = uHaze * (0.75 + 0.55 * exp(-max(at.z, 0.0) * 0.09));
	return mix(color, haze, fog * keep);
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

export const THING_VERTEX = `
${PLACE}
in vec3 position; in vec4 normal; in vec2 uv; in vec4 look;
in vec4 row0; in vec4 row1; in vec4 row2; in vec4 tintA; in vec4 tintB;
out vec3 vAt; out vec3 vNormal; out vec2 vUv; flat out vec4 vLook; flat out vec4 vTintA; flat out vec4 vTintB;
void main() {
	vec4 p = vec4(position, 1.0);
	vAt = vec3(dot(row0, p), dot(row1, p), dot(row2, p));
	vNormal = vec3(dot(row0.xyz, normal.xyz), dot(row1.xyz, normal.xyz), dot(row2.xyz, normal.xyz));
	vUv = uv; vLook = look; vTintA = tintA; vTintB = tintB;
	gl_Position = place(vAt);
}`;

export const THING_FRAGMENT = `
${LIGHT}${AROUND}${SHADOW}
in vec3 vAt; in vec3 vNormal; in vec2 vUv; flat in vec4 vLook; flat in vec4 vTintA; flat in vec4 vTintB;
out vec4 color;
void main() {
	float passed = abs(vAt.x - uPupX) < uReach ? smoothstep(-2.6, -0.5, vAt.y) : 1.0;
	float keep = min(passed, smoothstep(0.6, 1.7, distance(uEye, vAt)));
	if (uIsShop < 0.5 && keep < 0.99 && keep < 0.01 + fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(0.0671, 0.00584))))) discard;
	vec3 n = normalize(vNormal);
	vec3 albedo = texture(uColor, vUv).rgb;
	vec3 baked = texture(uBaked, vUv).rgb; baked *= baked * 3.0;
	// A rush order is the same box in blue: its second tint has a negative share.
	bool rush = vTintB.a < 0.0;
	if (rush) albedo = albedo.bgr * vec3(0.22, 0.48, 1.1);
	int slot = int(vLook.x + 0.5);
	vec3 slotColor = slot == 1 ? vTintA.rgb : slot == 2 || rush ? vTintB.rgb : uSlots[slot];
	float power = vLook.y / 32.0;
	float rough = vLook.z / 255.0, metal = vLook.w / 255.0;
	vec3 toEye = normalize(uEye - vAt);
	float facing = max(dot(n, toEye), 0.0);
	vec3 light;
	if (uIsShop > 0.5) {
		light = baked.r * vTintA.rgb * 1.15 + baked.g * vTintB.rgb * 1.15 + baked.b * uSlots[3] * 1.5;
		light += uAmbient * (0.55 + 0.45 * n.z) + uSky * 0.35 * max(n.z, 0.0);
	} else {
		vec3 side = streetLight(vAt.xy + n.xy * vec2(2.6, 3.0), 3.0);
		light = baked.r * slotColor * 1.3 + baked.g * uSlots[4] * 1.1 + side * 1.5;
		light += uAmbient * (0.9 + 0.5 * n.z);
		light += uKey * max(dot(n, uKeyFrom), 0.0) * shadowAt(vAt);
	}
	vec3 lit = albedo * light * (1.0 - 0.6 * metal);
	float edge = 0.04 + 0.96 * pow(1.0 - facing, 5.0);
	vec3 shine = around(reflect(-toEye, n)) * mix(vec3(edge), albedo, metal);
	lit += shine * (1.0 - rough) * (1.0 - rough) * (uIsShop > 0.5 ? 0.6 : 0.9);
	if (power > 0.0) {
		bool tube = rough > 0.25 && rough < 0.32 && dot(albedo, vec3(1)) > 2.6;
		float hot = slot == 5 || slot == 8 ? 0.10 : 0.42;
		vec3 core = mix(slotColor, vec3(dot(slotColor, vec3(0.34))) + 0.45, tube ? smoothstep(0.45, 1.0, facing) * hot : 0.08);
		lit = albedo * core * power * (tube ? 2.3 : slot == 6 ? 1.1 : 1.6) * uGlow * vTintA.a + lit * 0.2;
	}
	if (uIsShop > 0.5) lit = calm(lit);
	lit = fogged(lit, vAt, power > 0.0 ? 0.72 : 1.0);
	color = vec4(lit + uSlots[slot] * max(vTintB.a, 0.0), 1.0);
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
void main() {
	float y = vAt.y + uDistance;
	float x = vAt.x, ax = abs(x);
	bool walk = ax > 3.84;
	float soft = fwidth(x) * 0.8 + 0.004, softY = fwidth(y) + 0.01;
	vec2 at = vec2(x, y) / 8.0;
	vec4 relief = texture(uRoadRelief, at);
	float puddle = clamp(max(textureLod(uRoadRelief, at, 4.5).z, textureLod(uRoadRelief, at * 0.37 + 0.31, 4.0).z * 0.85), 0.0, 1.0);
	puddle = smoothstep(0.12, 0.88, puddle + (noise(vec2(x, y) * 7.0) - 0.5) * 0.18);
	vec3 albedo = texture(uRoadColor, at).rgb * 0.62;
	vec2 slope = (relief.xy * 2.0 - 1.0);
	vec3 glow = vec3(0);
	if (walk) {
		vec2 slab = vec2(ax - 3.96, y) / vec2(0.56, 0.72);
		slab.x += mod(floor(slab.y), 2.0) * 0.5;
		vec2 f = fract(slab), g = min(f, 1.0 - f) * vec2(0.56, 0.72);
		float joint = smoothstep(0.004, 0.02 + soft, min(g.x, g.y));
		albedo = mix(albedo * 0.35, albedo * (1.25 + 0.5 * hash(floor(slab))) * vec3(1.02, 0.96, 1.06), joint);
		slope *= 0.6; puddle *= 0.55 * joint;
		if (ax < 4.0) { albedo = vec3(0.34, 0.32, 0.4) * (0.8 + 0.4 * noise(vec2(y * 6.0, ax * 30.0))) * (0.55 + 0.45 * smoothstep(0.0, 0.03, abs(fract(y / 1.25) - 0.5) * 1.25 - 0.0)); puddle = 0.12; }
	} else {
		float worn = 0.55 + 0.45 * smoothstep(0.35, 0.6, noise(vec2(x * 9.0, y * 4.0)) * 0.6 + relief.x * 0.5);
		float dash = band(ax, 1.15, 0.055, soft) * smoothstep(0.0, softY, 1.55 - abs(mod(y, 6.0) - 3.0));
		float rim = band(ax, 3.55, 0.04, soft);
		albedo = mix(albedo, vec3(0.85), (dash + rim * 0.7) * worn);
		glow += uLine * dash * worn * 0.62;
		float stud = band(ax, 1.15, 0.05, soft) * smoothstep(softY, 0.0, abs(mod(y + 1.0, 6.0) - 3.0 - 2.55) - 0.10);
		glow += (x < 0.0 ? uEdgeA : uEdgeB) * stud * 0.9;
		puddle *= 1.0 - 0.5 * dash;
		vec2 lid = vec2(x - 2.3 * floor(hash(vec2(floor(y / 27.0), 3.0)) * 3.0 - 1.0), mod(y, 27.0) - 13.0);
		float d = length(lid);
		if (d < 0.42) {
			float groove = sin(lid.x * 60.0) * sin(lid.y * 60.0);
			albedo = vec3(0.16, 0.15, 0.2) * (0.8 + 0.5 * smoothstep(-0.2, 0.3, groove)) * smoothstep(0.0, 0.03, abs(d - 0.36));
			puddle = 0.35; slope = vec2(cos(lid.x * 60.0), cos(lid.y * 60.0)) * 0.12;
		}
	}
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
	vec2 shake_ = slope * vec2(0.10, 0.16) * near * mix(1.0, 0.35, puddle);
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
	if (vNormal.z < 0.5) { vec3 tube = x < 0.0 ? uEdgeA : uEdgeB; lit += mix(tube, vec3(1), 0.25) * smoothstep(0.052, 0.03, abs(vAt.z - 0.088)) * 2.8; }
	lit += glow;
	color = vec4(fogged(lit, vAt, 1.0), 1.0);
}`;

export const FULL_VERTEX = `
out vec2 vUv;
void main() { vUv = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(vUv * 2.0 - 1.0, 0.9999999, 1); }`;

export const SKY_FRAGMENT = `
${HASH}
in vec2 vUv; out vec4 color;
float oval(vec2 p, vec2 c, vec2 r) { return length((p - c) / r) - 1.0; }
vec4 skyline(vec2 a, float step_, float tall, float seed, float shift) {
	float u = (a.x + shift) / step_;
	float id = floor(u);
	float h = tall * (0.25 + 0.75 * pow(hash(vec2(id, seed)), 1.4));
	float w = 0.32 + 0.18 * hash(vec2(id, seed + 3.0));
	float f = abs(fract(u) - 0.5);
	if (hash(vec2(id, seed + 5.0)) > 0.5) h *= f < w * 0.5 ? 1.22 : 1.0;
	float inside = step(f, w) * step(a.y, h);
	float mast = step(f, 0.012) * step(a.y, h * 1.35) * step(0.6, hash(vec2(id, seed + 9.0)));
	vec2 pane = vec2(fract(u) * 11.0, a.y / step_ * 13.0);
	float lit = step(0.0, uMirror) * step(0.66, hash(floor(pane) + id * 7.0 + seed)) * step(0.25, fract(pane.x)) * step(0.35, fract(pane.y));
	return vec4(max(inside, mast), lit * inside, hash(vec2(id, seed + 1.0)), h);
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
	float star = smoothstep(0.10, 0.0, length(fract(s) - 0.5 - (vec2(hash(id), hash(id + 9.0)) - 0.5) * 0.7)) * step(0.93, hash(id + 4.0));
	color.rgb += star * (0.4 + 0.6 * sin(uTime * 2.0 + hash(id) * 40.0)) * smoothstep(0.1, 0.4, up) * 0.9;
	vec3 side = normalize(cross(uMoon, vec3(0, 0, 1))), over = cross(side, uMoon);
	vec2 m = vec2(dot(d, side), dot(d, over)) / uMoonSize * step(0.0, dot(d, uMoon));
	if (dot(d, uMoon) < 0.0) m = vec2(9.0);
	float r = length(m);
	color.rgb += (vec3(1.0, 0.80, 0.55) * 0.30 + uSignA * 0.18) * exp(-max(r - 1.0, 0.0) * 1.5) * step(1.0, r);
	if (r < 1.03) {
		float seas = cloud(m * 2.3 + 4.0);
		vec3 face = mix(vec3(1.25, 0.74, 0.38), vec3(1.35, 0.98, 0.60), seas) * (0.80 + 0.25 * sqrt(max(1.0 - r * r, 0.0)));
		float paw = oval(m, vec2(0, -0.26), vec2(0.38, 0.31));
		paw = min(paw, min(oval(m, vec2(-0.48, 0.10), vec2(0.15, 0.20)), oval(m, vec2(0.48, 0.10), vec2(0.15, 0.20))));
		paw = min(paw, min(oval(m, vec2(-0.18, 0.38), vec2(0.15, 0.21)), oval(m, vec2(0.18, 0.38), vec2(0.15, 0.21))));
		face = mix(face, vec3(0.86, 0.52, 0.42), smoothstep(0.12, -0.12, paw + (seas - 0.5) * 0.5) * 0.75);
		color.rgb = mix(color.rgb, face * 1.05, smoothstep(1.02, 0.985, r));
	}
	float c = cloud(vec2(a.x * 3.0 + uTime * 0.006, up * 9.0) + 3.0);
	color.rgb = mix(color.rgb, uMiddle * 0.8 + uHaze * 0.9, smoothstep(0.50, 0.82, c) * smoothstep(0.02, 0.12, up) * smoothstep(0.75, 0.25, up) * 0.65);
	for (int i = 0; i < 2; i++) {
		float k = float(i);
		vec4 t = skyline(a, 0.075 - 0.025 * (1.0 - k), 0.33 - 0.09 * k, 3.0 + k * 11.0, 0.013 * k);
		vec3 wall = mix(uMiddle, uHaze, 0.55 - 0.30 * k) * (0.60 - 0.22 * k);
		vec3 pane = t.z < 0.6 ? vec3(1.0, 0.75, 0.42) : t.z < 0.8 ? uSignA : uSignB;
		color.rgb = mix(color.rgb, mix(wall, uHaze, smoothstep(0.14, 0.0, up) * 0.6) + pane * t.y * (0.28 + 0.35 * k), t.x);
	}
	color.rgb = mix(color.rgb, uHaze * 1.35, smoothstep(0.085, -0.01, up));
}`;

export const TOWER_VERTEX = `
${PLACE}
in vec4 row0; in vec4 row1; in vec4 tintA;
out vec3 vAt; out vec3 vNormal; out vec3 vCell; flat out vec4 vTint; flat out float vSeed;
const vec3 FACE[36] = vec3[36](
	vec3(0,0,0),vec3(1,0,0),vec3(1,0,1),vec3(0,0,0),vec3(1,0,1),vec3(0,0,1), vec3(1,1,0),vec3(0,1,0),vec3(0,1,1),vec3(1,1,0),vec3(0,1,1),vec3(1,1,1),
	vec3(0,1,0),vec3(0,0,0),vec3(0,0,1),vec3(0,1,0),vec3(0,0,1),vec3(0,1,1), vec3(1,0,0),vec3(1,1,0),vec3(1,1,1),vec3(1,0,0),vec3(1,1,1),vec3(1,0,1),
	vec3(0,0,1),vec3(1,0,1),vec3(1,1,1),vec3(0,0,1),vec3(1,1,1),vec3(0,1,1), vec3(0),vec3(0),vec3(0),vec3(0),vec3(0),vec3(0));
const vec3 WAY[6] = vec3[6](vec3(0,-1,0), vec3(0,1,0), vec3(-1,0,0), vec3(1,0,0), vec3(0,0,1), vec3(0,0,-1));
void main() {
	vec3 p = FACE[gl_VertexID];
	vNormal = WAY[gl_VertexID / 6];
	vCell = p * row1.xyz;
	vAt = row0.xyz + vCell; vTint = tintA; vSeed = row1.w;
	gl_Position = place(vAt);
}`;

export const TOWER_FRAGMENT = `
${LIGHT}${HASH}
in vec3 vAt; in vec3 vNormal; in vec3 vCell; flat in vec4 vTint; flat in float vSeed;
out vec4 color;
void main() {
	float u = abs(vNormal.x) > 0.5 ? vCell.y : vCell.x, v = vCell.z;
	vec2 g = vec2(u / 1.9, v / 2.9), id = floor(g), f = fract(g);
	float own = hash(id + vSeed * 91.0);
	float pane = step(0.0, uMirror) * step(0.18, f.x) * step(f.x, 0.82) * step(0.28, f.y) * step(f.y, 0.80) * step(abs(vNormal.z), 0.5);
	float far = smoothstep(130.0, 60.0, vAt.y);
	vec3 wall = mix(uHaze * 0.34, uAmbient * 0.7, 0.35) * (0.7 + 0.3 * hash(vec2(vSeed, 3.0)));
	wall *= 0.85 + 0.15 * step(0.08, f.y);
	wall += vTint.rgb * exp(-max(v - 9.0, 0.0) * 0.10) * 0.10;
	vec3 lamp = own > 0.86 ? vTint.rgb * 0.9 : own > 0.62 ? vec3(1.0, 0.66, 0.34) : vec3(0.6, 0.75, 1.0) * 0.7;
	float on = step(0.52, own);
	vec3 lit = mix(wall, on > 0.5 ? lamp * (0.45 + 0.55 * hash(id + 5.0)) * (0.7 + 0.5 * f.y) : wall * 0.4, pane);
	if (fract(vSeed * 7.3) > 0.45) lit += vTint.rgb * smoothstep(0.16, 0.05, abs(u - 0.25)) * 1.6;
	lit = calm(lit);
	color = vec4(fogged(lit, vAt, 1.0), 1.0);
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
	} else if ((vKind > 8.5 && vKind < 9.5) || vKind > 15.5) {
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
	} else if (vParam < 0.5) {
		// Turbo smash target: four clean chamfered corners, the hazard's face left clear.
		vec2 q = abs(vUv);
		float d = max(max(q.x, q.y) - 0.88, (q.x + q.y - 1.6) * 0.7071068);
		float fw = max(fwidth(d), 0.011);
		a = (smoothstep(0.034 + fw, 0.012, abs(d)) + exp(-abs(d) * 20.0) * 0.22) * smoothstep(0.42, 0.46, min(q.x, q.y)) * smoothstep(1.0, 0.94, max(q.x, q.y));
	} else {
		// Downward double neon chevron hovering above the next smashable hazard.
		float c1 = abs(vUv.y + 0.16 - abs(vUv.x) * 0.82);
		float c2 = abs(vUv.y - 0.34 - abs(vUv.x) * 0.82);
		float ch = min(c1, c2);
		float fw = max(fwidth(ch), 0.014);
		a = (smoothstep(0.055 + fw, 0.012, ch) + exp(-ch * 14.0) * 0.22) * smoothstep(0.78, 0.64, abs(vUv.x)) * smoothstep(0.95, 0.80, abs(vUv.y));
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
	// Narkowicz's fit of the ACES curve; mixed channels let neon burn toward white.
	x = mat3(0.93, 0.025, 0.035, 0.05, 0.92, 0.05, 0.02, 0.045, 0.90) * x;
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
	vec3 c = film(sum * uDim);
	c = pow(c, vec3(1.0 / 2.2));
	c = mix(vec3(dot(c, vec3(0.3, 0.55, 0.15))), c, 1.12);
	c += uTint;
	c += (fract(sin(dot(gl_FragCoord.xy + uTime, vec2(41.3, 289.1))) * 29871.3) - 0.5) * 0.018;
	color = vec4(c, 1.0);
}`;
