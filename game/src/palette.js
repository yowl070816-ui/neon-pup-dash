// The light of each district and of the final sprint, in linear colour.

// One family of colours each: red, gold and green light belong to hazards, snacks and the owls' windows.
const LOOKS = [
	{ // Lantern Row: indigo night
		top: '#0a0630', middle: '#381f8c', low: '#a04fc0', haze: '#6646bc', ambient: '#5a50ac', key: '#ffe8d0', edges: ['#7a6cff', '#5a8cff'],
		signs: ['#8a5cff', '#6a6cff', '#a050f0', '#5a80ff'], trims: ['#4fb0ff', '#ffc080', '#ff58d0', '#58c8f0'],
	},
	{ // Noodle Docks: deep teal water light
		top: '#01141c', middle: '#04505e', low: '#18c09a', haze: '#0f8c84', ambient: '#1c7c80', key: '#eaf5ff', edges: ['#19c3e8', '#19c3e8'],
		signs: ['#12c4d8', '#1fa8d0', '#20ccaa', '#2f9cf0'], trims: ['#9fe4ff', '#58a8ff', '#ff62c0', '#ffd0a0'],
	},
	{ // Arcade Hill: electric blue
		top: '#02083e', middle: '#0c2cb4', low: '#3f7cff', haze: '#2450dc', ambient: '#2c50c0', key: '#eceaff', edges: ['#4f8dff', '#4f8dff'],
		signs: ['#3f7cff', '#5a5cff', '#2fa0ff', '#7a7cff'], trims: ['#7fd0ff', '#e45cff', '#5ab0ff', '#d0e0ff'],
	},
	{ // Sunrise Line: the night gives way
		top: '#4a1450', middle: '#b83c74', low: '#ff9468', haze: '#c4587c', ambient: '#94487c', key: '#ffd8b0', edges: ['#ff9ec8', '#ff9ec8'],
		signs: ['#e070d8', '#b478ff', '#f088b8', '#9088ff'], trims: ['#8ad0ff', '#ffe0b0', '#d45cff', '#ffc0d8'],
	},
	{ // The final sprint: the sun is up behind the last gate, while road shadows stay cool so hazards and boxes pop
		top: '#5c2c58', middle: '#e07848', low: '#ffd070', haze: '#d28058', ambient: '#5a4a78', key: '#ffe4b0', edges: ['#ffb060', '#ffb060'],
		signs: ['#f08c60', '#d078c0', '#ffa860', '#b07cf0'], trims: ['#ffe0b0', '#8ad0ff', '#ffb070', '#ffc0d8'],
	},
];

export function linear(hex) {
	const n = parseInt(hex.slice(1), 16);
	return [n >> 16, (n >> 8) & 255, n & 255].map((v) => (v / 255) ** 2.2);
}

const READY = LOOKS.map((look) => Object.fromEntries(Object.entries(look).map(([name, value]) => [name, Array.isArray(value) ? value.map(linear) : linear(value)])));

export const mix = (a, b, share) => a.map((v, i) => v + (b[i] - v) * share);
export const scaled = (color, by) => color.map((v) => v * by);

export function lookOf(index, fade) {
	const now = READY[index];
	if (fade >= 1 || index === 0) return now;
	const before = READY[index - 1];
	return Object.fromEntries(Object.keys(now).map((name) => [name, Array.isArray(now[name][0]) ? now[name].map((c, i) => mix(before[name][i], c, fade)) : mix(before[name], now[name], fade)]));
}

export const DANGER = linear('#ff2a20');
export const SNACK = linear('#ffb01a');
export const DOOR = linear('#22ff9c');
export const BOARD = linear('#22d8ff');
export const RUSH = linear('#2b8cff');

/** Light slots in the order of SLOTS in art/kit.py. 1 and 2 are a shop's own. */
export const SLOT_COLORS = [[0, 0, 0], [1, 1, 1], [1, 1, 1], linear('#ffb870'), linear('#e4f0ff'), DANGER, SNACK, DOOR, linear('#ff1a26')];
