// The light of each district and of the final sprint, in linear colour.

// One family of colours each: red, gold and green light belong to hazards, snacks and the owls' windows.
const LOOKS = [
	{ // Lantern Row: deep indigo night
		top: '#080526', middle: '#2d1874', low: '#8a42aa', haze: '#5438a2', ambient: '#463e8c', key: '#ffe8d0', edges: ['#7a6cff', '#5a8cff'],
		signs: ['#7e56e8', '#6064e8', '#904cd8', '#5478e8'], trims: ['#4ba4f0', '#e8b078', '#e654be', '#52b8e0'],
	},
	{ // Noodle Docks: deep teal water light
		top: '#011118', middle: '#06606e', low: '#14a686', haze: '#0d7670', ambient: '#166468', key: '#eaf5ff', edges: ['#19c3e8', '#19c3e8'],
		signs: ['#12b0c4', '#1d94ba', '#1cb498', '#2a8cd8'], trims: ['#8ed4f0', '#5098e8', '#e85cb0', '#e8be92'],
	},
	{ // Arcade Hill: deep electric blue
		top: '#020838', middle: '#0c3cb0', low: '#3684f4', haze: '#2050c0', ambient: '#2248a2', key: '#eceaff', edges: ['#4f8dff', '#4f8dff'],
		signs: ['#386ee8', '#5052e8', '#2a90e8', '#6e70e8'], trims: ['#72bfe8', '#cf54e8', '#529ce8', '#bccce8'],
	},
	{ // Sunrise Line: rose-indigo dawn
		top: '#3e1146', middle: '#7a2c82', low: '#e6825c', haze: '#ac4a6c', ambient: '#7a3b68', key: '#ffd8b0', edges: ['#ff9ec8', '#ff9ec8'],
		signs: ['#ca62c4', '#9f6be8', '#dc78a8', '#807ae8'], trims: ['#7ec0eb', '#ebd0a4', '#c052e8', '#ebb0c8'],
	},
	{ // The final sprint: sunrise behind the last gate, cool road shadows so hazards and boxes pop
		top: '#52264e', middle: '#d26e42', low: '#f5c468', haze: '#c47450', ambient: '#4e406a', key: '#ffe4b0', edges: ['#ffb060', '#ffb060'],
		signs: ['#de8058', '#be6eb0', '#eb9a58', '#a070dc'], trims: ['#ebd0a4', '#7ec0eb', '#eba468', '#ebb0c8'],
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
