// The light of each district, in linear colour.

// One family of colours each: red, gold and green light belong to hazards, snacks and the owls' windows.
const LOOKS = [
	{ // Lantern Row: indigo night
		top: '#0a0630', middle: '#381f8c', low: '#a04fc0', haze: '#6646bc', ambient: '#5a50ac', key: '#ffe8d0', edges: ['#7a6cff', '#5a8cff'],
		signs: ['#8a5cff', '#6a6cff', '#a050f0', '#5a80ff'], trims: ['#4fb0ff', '#ffc080', '#8a7bff', '#58c8f0'],
	},
	{ // Noodle Docks: deep teal water light
		top: '#02101f', middle: '#06406e', low: '#20b0a8', haze: '#1a8494', ambient: '#2c6c8c', key: '#eaf5ff', edges: ['#19c3e8', '#19c3e8'],
		signs: ['#12b9e8', '#2f9ce0', '#25c8b8', '#3f8cff'], trims: ['#9fe4ff', '#58a8ff', '#40c8d0', '#ffd0a0'],
	},
	{ // Arcade Hill: electric blue
		top: '#040a3c', middle: '#1a34a8', low: '#5a90ff', haze: '#3a60d4', ambient: '#445cb4', key: '#eceaff', edges: ['#4f8dff', '#4f8dff'],
		signs: ['#3f7cff', '#5a5cff', '#2fa0ff', '#7a7cff'], trims: ['#7fd0ff', '#a098ff', '#5ab0ff', '#d0e0ff'],
	},
	{ // Sunrise Line: the night gives way
		top: '#3a1c6c', middle: '#a8508c', low: '#ffb070', haze: '#b4749c', ambient: '#80589c', key: '#ffd8b0', edges: ['#ff9ec8', '#ff9ec8'],
		signs: ['#b07cf0', '#8f7cff', '#c890e0', '#7a90ff'], trims: ['#8ad0ff', '#ffe0b0', '#b09cff', '#c0b0ff'],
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
