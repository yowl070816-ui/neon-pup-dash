// Every sound is synthesised here: a tune that gains layers with the districts, and the street's effects.
import { keep, recall } from './memory.js';

const LOOKAHEAD = 0.18;
const TEMPO = [114, 122, 130, 138, 150];

// Notes are semitones above A. The sprint lifts the tune a whole tone.
const _ = null;
const ROOTS = [0, -4, 3, -2]; // Am F C G
const TRIADS = [[0, 3, 7], [-4, 0, 3], [-5, 3, 7], [-2, 2, 5]];
const BASS = [0, _, 0, 12, _, 0, _, 0, 0, _, 0, 12, _, 0, 12, 0];
const ARP = [0, 1, 2, 3, 2, 1, 2, 3, 0, 1, 2, 3, 4, 3, 2, 1];
const TUNE = [
	[7, _, _, 7, _, 10, _, 12, _, _, 10, _, 7, _, 5, _],
	[3, _, _, 3, _, 5, _, 7, _, _, 3, _, 0, _, _, _],
	[10, _, _, 10, _, 7, _, 5, _, _, 7, _, 10, _, _, _],
	[5, _, _, 5, _, 7, _, 5, _, _, 2, _, -2, _, _, _],
	[7, _, _, 7, _, 10, _, 12, _, _, 10, _, 7, _, 12, _],
	[15, _, _, 12, _, 8, _, 7, _, _, 8, _, 12, _, _, _],
	[15, _, _, 14, _, 10, _, 7, _, _, 10, _, 12, _, _, _],
	[14, _, _, 12, _, 10, _, 5, _, _, 7, _, 10, _, 14, _],
];

export function createSound() {
	let ctx = null;
	let out, music, pump, tint, echo, noise, wind;
	let muted = recall('muted') === '1';
	let playing = false;
	let flying = false, diving = false;
	let stepIndex = 0;
	let nextStep = 0;
	let level = 0;
	let key = 0;

	function wake() {
		if (ctx) {
			if (ctx.state !== 'running') ctx.resume();
			return;
		}
		const Context = globalThis.AudioContext ?? globalThis.webkitAudioContext;
		if (!Context) return;
		ctx = new Context();
		out = ctx.createGain();
		music = ctx.createGain();
		out.gain.value = muted ? 0 : 1;
		music.gain.value = 0.84;
		const glue = squeeze(-20, 3, 0.006, 0.18);
		const headroom = ctx.createGain();
		headroom.gain.value = 0.85;
		// Leave quiet sounds untouched. Round off rare overlapping hits above 0.7.
		const ceiling = ctx.createWaveShaper();
		ceiling.curve = Float32Array.from({ length: 1025 }, (_, i) => {
			const x = i / 512 - 1;
			const over = Math.abs(x) - 0.7;
			return over <= 0 ? x : Math.sign(x) * (0.7 + 0.095 * Math.tanh(over / 0.095));
		});
		out.connect(glue).connect(squeeze(-3, 20, 0.001, 0.08)).connect(headroom).connect(ceiling).connect(ctx.destination);

		pump = ctx.createGain();
		tint = sieve('lowpass', 16000);
		pump.connect(tint).connect(music).connect(out);

		echo = ctx.createGain();
		const delay = ctx.createDelay(1);
		const again = ctx.createGain();
		const soft = sieve('lowpass', 3200);
		delay.delayTime.value = 0.34;
		again.gain.value = 0.34;
		echo.connect(delay).connect(soft).connect(again).connect(delay);
		soft.connect(out);

		noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
		const data = noise.getChannelData(0);
		for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

		const air = ctx.createBufferSource();
		air.buffer = noise;
		air.loop = true;
		const band = sieve('bandpass', 420);
		band.Q.value = 0.8;
		const loud = ctx.createGain();
		loud.gain.value = 0;
		air.connect(band).connect(loud).connect(out);
		air.start();
		wind = { band, loud };
	}

	function squeeze(threshold, ratio, attack, release) {
		const node = ctx.createDynamicsCompressor();
		Object.entries({ threshold, ratio, attack, release, knee: ratio > 10 ? 0 : 12 }).forEach(([name, value]) => (node[name].value = value));
		return node;
	}

	function sieve(type, from, when = 0, to = from, length = 1) {
		const filter = ctx.createBiquadFilter();
		filter.type = type;
		filter.frequency.setValueAtTime(from, when);
		if (to !== from) filter.frequency.exponentialRampToValueAtTime(to, when + length);
		return filter;
	}

	const pitch = (semitones) => 110 * 2 ** ((semitones + key) / 12);

	function place(node, bus, pan, wet) {
		let last = node;
		if (pan && ctx.createStereoPanner) {
			last = ctx.createStereoPanner();
			last.pan.value = pan;
			node.connect(last);
		}
		last.connect(bus);
		if (wet) {
			const share = ctx.createGain();
			share.gain.value = wet;
			last.connect(share).connect(echo);
		}
	}

	function tone(when, freq, length, { type = 'triangle', gain = 0.2, to = freq, bus = out, cutoff = 7000, close = cutoff, attack = 0.005, detune = 0, pan = 0, wet = 0 } = {}) {
		const amp = ctx.createGain();
		const filter = sieve('lowpass', cutoff, when, close, length);
		amp.gain.setValueAtTime(0.0001, when);
		amp.gain.exponentialRampToValueAtTime(gain, when + attack);
		amp.gain.exponentialRampToValueAtTime(0.0001, when + length);
		for (const cents of detune ? [-detune, detune] : [0]) {
			const osc = ctx.createOscillator();
			osc.type = type;
			osc.detune.value = cents;
			osc.frequency.setValueAtTime(freq, when);
			if (to !== freq) osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), when + length);
			osc.connect(filter);
			osc.start(when);
			osc.stop(when + length + 0.02);
		}
		filter.connect(amp);
		place(amp, bus, pan, wet);
	}

	function bell(when, note, gain, length = 0.3, pan = 0) {
		tone(when, pitch(note), length, { gain, pan, wet: 0.25 });
		tone(when, pitch(note) * 3, length * 0.35, { type: 'sine', gain: gain * 0.35, pan });
	}

	function hiss(when, length, { gain = 0.2, from = 4000, to = from, type = 'bandpass', bus = out, pan = 0, swell = false } = {}) {
		const source = ctx.createBufferSource();
		source.buffer = noise;
		source.loop = true;
		const filter = sieve(type, from, when, to, length);
		const amp = ctx.createGain();
		amp.gain.setValueAtTime(0.0001, when);
		if (swell) amp.gain.exponentialRampToValueAtTime(gain, when + length - 0.03);
		else amp.gain.linearRampToValueAtTime(gain, when + 0.0015);
		amp.gain.exponentialRampToValueAtTime(0.0001, when + length);
		source.connect(filter).connect(amp);
		place(amp, bus, pan, 0);
		source.start(when, Math.random() * 0.5);
		source.stop(when + length + 0.02);
	}

	function playStep(when, sixteenth) {
		const step = stepIndex % 16;
		const bar = Math.floor(stepIndex / 16);
		const root = ROOTS[bar % 4];
		const triad = TRIADS[bar % 4];
		const chord = [...triad, triad[0] + 12, triad[1] + 12];

		if (step === 0) for (const note of triad) tone(when, pitch(note + 12), sixteenth * 15, { type: 'sawtooth', gain: playing ? 0.075 : 0.085, cutoff: 1100 + level * 350, attack: 0.12, detune: 9, bus: pump, pan: note / 14 });
		if ((playing && !flying) || step % 2 === 0) tone(when, pitch(chord[ARP[step]] + 24), sixteenth * 1.8, { type: 'square', gain: 0.1, cutoff: 2200 + level * 800, close: 1000, bus: pump, pan: step % 4 < 2 ? -0.45 : 0.45, wet: 0.3 });
		if (!playing) return;

		if (step % 4 === 0) {
			tone(when, 135, 0.17, { type: 'sine', gain: 0.72, to: 42, bus: music, attack: 0.002 });
			hiss(when, 0.012, { gain: 0.25, from: 3500, bus: music });
			pump.gain.setValueAtTime(0.45, when);
			pump.gain.linearRampToValueAtTime(1, when + sixteenth * 2.6);
		}
		if (step % 8 === 4) {
			hiss(when, 0.17, { gain: 0.5, from: 1900, to: 1500, bus: music });
			tone(when, 230, 0.09, { gain: 0.3, to: 150, bus: music });
		}
		if (bar % 4 === 3 && step >= 13) hiss(when, 0.08, { gain: 0.2 + (step - 12) * 0.07, from: 2300, bus: music });
		if (step % 4 === 2) hiss(when, 0.09, { gain: 0.24, from: 8000, type: 'highpass', bus: pump, pan: 0.2 });
		else if (level >= 1) hiss(when, 0.03, { gain: step % 2 ? 0.08 : 0.12, from: 9500, type: 'highpass', bus: pump, pan: -0.2 });

		const low = BASS[step];
		if (low !== null && (!flying || step % 4 === 0)) tone(when, pitch(root + low - 12), sixteenth * 1.5, { type: 'sawtooth', gain: 0.17, cutoff: 1700 + level * 350, close: 420, bus: pump });

		// Answer the kick on the offbeat and let the hats run ahead of the next beat.
		if (level === 4 && step % 4 === 2) {
			const pan = step % 8 === 2 ? -0.55 : 0.55;
			tone(when, pitch(root + 12), sixteenth * 2, { gain: 0.17, cutoff: 1500, close: 420, bus: pump });
			hiss(when + sixteenth * 1.5, 0.045, { gain: 0.14, from: 7100, type: 'highpass', pan, bus: pump });
		}

		const note = TUNE[bar % 8][step];
		if (note === null) return;
		tone(when, pitch(note + 24), sixteenth * 2.7, { type: level >= 1 ? 'sawtooth' : 'triangle', gain: level >= 1 ? 0.2 : 0.28, cutoff: 4200 + level * 900, close: 1700, detune: 7, bus: pump, wet: 0.35 });
		if (level >= 2) tone(when, pitch(note + 12), sixteenth * 2.4, { type: 'square', gain: 0.085, cutoff: 2600, bus: pump });
		if (level >= 3) tone(when, pitch(note + 36), sixteenth * 1.6, { gain: 0.09, bus: pump, pan: 0.3, wet: 0.4 });
	}

	// Brief directional calls leave a pause before the jump or slide.
	function near(kind, side = 0) {
		if (!ctx) return;
		const t = ctx.currentTime + 0.005;
		const pan = Math.max(-1, Math.min(1, side)) * 0.42;
		if (kind === 'steamer') {
			tone(t, 640, 0.16, { gain: 0.072, to: 960, attack: 0.04, pan });
			hiss(t, 0.15, { gain: 0.085, from: 920, to: 2200, pan });
			tone(t + 0.135, 265, 0.18, { gain: 0.115, to: 138, pan });
			tone(t + 0.135, 590, 0.08, { gain: 0.048, to: 420, pan });
		} else if (kind === 'crab') {
			for (const i of [0, 1]) {
				const snap = t + i * 0.112;
				hiss(snap, 0.055, { gain: 0.17, from: 3100, to: 1500, pan });
				tone(snap, 1270 - i * 260, 0.066, { gain: 0.092, to: 640, attack: 0.002, pan });
			}
		} else if (kind === 'claw') {
			tone(t, 980, 0.33, { type: 'sawtooth', gain: 0.055, to: 260, cutoff: 1800, close: 640, attack: 0.065, pan });
			tone(t + 0.085, 360, 0.23, { gain: 0.046, to: 112, attack: 0.075, pan });
		} else if (kind === 'roller') {
			for (let i = 0; i < 5; i++) {
				const beat = t + i * (0.086 - i * 0.005);
				tone(beat, 128 + 16 * i, 0.14, { gain: 0.026 + i * 0.018, to: 88, pan });
				hiss(beat, 0.105, { gain: 0.025 + i * 0.016, from: 550 + i * 180, to: 360, pan });
			}
		}
	}

	const effects = {
		near: (t, { kind, side }) => near(kind, side),
		swerve: (t, { side }) => hiss(t, 0.15, { gain: 0.3, from: 700, to: 2600, pan: side * 0.5 }),
		jump: (t, { ramp }) => {
			tone(t, 250, ramp ? 0.5 : 0.24, { gain: 0.24, to: ramp ? 1600 : 820 });
			hiss(t, 0.2, { gain: 0.14, from: 900, to: 4200 });
		},
		slide: (t) => {
			hiss(t, 0.42, { gain: 0.5, from: 3600, to: 600 });
			tone(t, 420, 0.24, { type: 'sawtooth', gain: 0.12, to: 130, cutoff: 1600 });
		},
		land: (t) => {
			tone(t, 150, 0.11, { type: 'sine', gain: 0.4, to: 58 });
			hiss(t, 0.08, { gain: 0.12, from: 1200, to: 500 });
		},
		catch: (t, { boxes, rush, spare }) => {
			if (rush) {
				[0, 7, 12, 19, 24].forEach((note, i) => bell(t + i * 0.045, 24 + note, 0.2, 0.34, i % 2 ? 0.3 : -0.3));
				hiss(t, 0.35, { gain: 0.16, from: 2500, to: 9000 });
			} else bell(t, 24 + [0, 3, 7, 10, 12][boxes - 1] + (spare ? 3 : 0), 0.15, 0.2);
		},
		throw: (t, { side }) => {
			hiss(t, 0.2, { gain: 0.34, from: 1100, to: 5200, pan: side * 0.3 });
			tone(t, 380, 0.16, { gain: 0.16, to: 980, pan: side * 0.3 });
		},
		/** Three short rhythm cues leading into the perfect throw moment: two dry taps, then a bright chime on beat 3. */
		beat: (t, { beat, side = 0, fed = 0 }) => {
			// Stay subtle beneath the music, and soften further once the player has fed six owls.
			const level = fed >= 6 ? 0.55 : 1;
			const pan = side * 0.45;
			if (beat < 3) {
				const note = beat === 1 ? 24 : 27;
				tone(t, pitch(note), 0.045, { type: 'triangle', gain: 0.095 * level, to: pitch(note - 5), cutoff: 2800, attack: 0.002, pan });
				hiss(t, 0.014, { gain: 0.045 * level, from: 3200, pan });
			} else {
				tone(t, pitch(36), 0.13, { type: 'sine', gain: 0.13 * level, attack: 0.002, pan, wet: 0.15 });
				tone(t, pitch(43), 0.085, { type: 'sine', gain: 0.055 * level, attack: 0.002, pan });
			}
		},
		/** A chord that climbs with the combo, and a pleased owl. */
		deliver: (t, { combo, perfect, side, full, off = null }) => {
			const lift = [0, 3, 5, 7, 10, 12, 12, 12][Math.min(combo, 8) - 1];
			if (perfect) {
				// Pop in the centre, then resolve the octave on the owl's side.
				tone(t, pitch(12 + lift), 0.19, { type: 'sine', gain: 0.32, to: pitch(lift) });
				bell(t, 24 + lift, 0.21, 0.28, -side * 0.25);
				bell(t + 0.058, 31 + lift, 0.19, 0.25);
				bell(t + 0.14, 36 + lift, 0.24, 0.48, side * 0.38);
				tone(t + 0.14, pitch(24 + lift), 0.42, { gain: 0.14, pan: side * 0.38 });
			} else {
				// Still rewarding when slightly off-beat: early throws feel crisper/faster, late throws slightly warmer/broader.
				const early = off !== null && off > 0;
				const late = off !== null && off < 0;
				const step = early ? 0.028 : late ? 0.068 : 0.045;
				const length = early ? 0.36 : late ? 0.48 : 0.45;
				const cutoff = early ? 3000 : late ? 1750 : 2400;
				bell(t, 12 + lift, 0.24, length, side * 0.4);
				bell(t + step, 19 + lift, late ? 0.2 : 0.24, length, side * 0.4);
				tone(t, pitch(lift), 0.3, { type: 'sawtooth', gain: 0.13, cutoff, close: 400, detune: 8 });
			}
			if (full) [0, 7, 12].forEach((note, i) => bell(t + 0.16 + i * 0.05, 36 + note, 0.14, 0.34, (i - 1) * 0.35));
			const reply = t + (perfect ? 0.21 : 0.10);
			for (const [late, long] of [[0, 0.10], [0.14, 0.24]]) tone(reply + late, 470, long, { type: 'sine', gain: 0.19, to: 390, attack: 0.03, pan: side * 0.6, wet: 0.3 });
		},
		/** A brief, light stall signature layered quietly over deliver so every stop feels distinct without adding clutter. */
		stall: (t, { stall, side = 0, perfect = false }) => {
			const pan = side * 0.55;
			const lift = perfect ? 1.18 : 1;
			const at = t + 0.07;
			if (stall === 'window') {
				[36, 43].forEach((note, i) => tone(at + i * 0.055, pitch(note), 0.11, { type: 'sine', gain: 0.05 * lift, attack: 0.004, pan, wet: 0.2 }));
			} else if (stall === 'noodles') {
				hiss(at, 0.15, { gain: 0.07 * lift, from: 1800, to: 3200, pan });
			} else if (stall === 'nest') {
				hiss(at, 0.085, { gain: 0.048 * lift, from: 4200, to: 2600, pan });
				tone(at + 0.02, 920, 0.065, { type: 'sine', gain: 0.045 * lift, to: 1320, attack: 0.004, pan });
			} else if (stall === 'tea') {
				[420, 540, 660].forEach((freq, i) => tone(at + i * 0.04, freq, 0.042, { type: 'sine', gain: 0.06 * lift, to: freq * 1.7, attack: 0.003, pan }));
			} else if (stall === 'arcade') {
				[24, 31, 36].forEach((note, i) => tone(at + i * 0.034, pitch(note), 0.036, { type: 'square', gain: 0.042 * lift, cutoff: 3000, attack: 0.002, pan }));
			} else if (stall === 'lantern') {
				tone(at, pitch(31), 0.18, { type: 'sine', gain: 0.055 * lift, attack: 0.025, pan, wet: 0.25 });
			} else if (stall === 'pagoda') {
				[40, 45, 48].forEach((note, i) => tone(at + i * 0.045, pitch(note), 0.17, { type: 'sine', gain: 0.046 * lift, attack: 0.003, pan, wet: 0.28 }));
			} else if (stall === 'letterbox') {
				[0, 0.048].forEach((delay) => hiss(at + delay, 0.045, { gain: 0.06 * lift, from: 2900, to: 1400, pan }));
			}
		},
		short: (t, { side }) => {
			hiss(t, 0.14, { gain: 0.3, from: 1500, to: 400, pan: side * 0.5 });
			tone(t, 240, 0.2, { type: 'square', gain: 0.1, to: 120, cutoff: 1200, pan: side * 0.5 });
		},
		empty: (t) => [0, 0.09].forEach((late) => tone(t + late, 190, 0.07, { type: 'square', gain: 0.1, cutoff: 1100 })),
		missed: (t) => [0, -2, -5].forEach((note, i) => tone(t + i * 0.09, pitch(12 + note), 0.2, { type: 'square', gain: 0.13, cutoff: 1500 })),
		moves: (t, { many }) => {
			// One quick step up the scale for every move made.
			for (let i = 0; i <= many; i++) bell(t + i * 0.055, 24 + [0, 7, 12, 19][i], 0.13, 0.28, (i % 2 ? 0.3 : -0.3));
			hiss(t, 0.2, { gain: 0.16, from: 2400, to: 7000 });
		},
		close: (t, { side = 0 }) => {
			hiss(t, 0.26, { gain: 0.4, from: 5400, to: 800, pan: side * 0.55 });
			bell(t + 0.035, 36, 0.13, 0.24, side * 0.45);
			bell(t + 0.075, 43, 0.09, 0.22, -side * 0.35);
		},
		crash: (t) => {
			hiss(t, 0.5, { gain: 0.95, from: 2600, to: 160, type: 'lowpass' });
			tone(t, 200, 0.45, { type: 'sawtooth', gain: 0.45, to: 36, cutoff: 1700, close: 200 });
			tone(t, 95, 0.4, { type: 'sine', gain: 0.45, to: 32 });
			[0, 0.09, 0.16, 0.26].forEach((late, i) => hiss(t + 0.12 + late, 0.05, { gain: 0.2, from: 1400 + i * 300, pan: i % 2 ? 0.5 : -0.5 }));
			tint.frequency.cancelScheduledValues(t);
			tint.frequency.setValueAtTime(420, t);
			tint.frequency.exponentialRampToValueAtTime(16000, t + 1.1);
		},
		crew: (t) => {
			// Four soft calls answer the last delivery chime.
			[12, 19, 24, 31].forEach((n, i) => tone(t + 0.10 + i * 0.067, pitch(n + 2), 0.21, {
				type: 'sine', gain: 0.24, to: pitch(n), pan: (i - 1.5) * 0.27, wet: 0.24, attack: 0.018,
			}));
		},
		lift: (t) => {
			flying = true;
			for (const side of [-1, 1]) {
				for (let i = 0; i < 3; i++) hiss(t + i * 0.16, 0.16, { from: 530, to: 3600, swell: true, gain: 0.29 - i * 0.055, pan: side * 0.68 });
				tone(t, pitch(7), 0.56, { type: 'sine', to: pitch(31), gain: 0.18, attack: 0.065, pan: side * 0.32, detune: 4 });
			}
			bell(t + 0.23, 36, 0.15, 0.38);
		},
		letGo: (t) => {
			flying = false;
			bell(t, 31, 0.21, 0.33, -0.32);
			bell(t + 0.095, 24, 0.23, 0.38, 0.32);
		},
		dive: (t) => {
			flying = false;
			diving = true;
			// Give the descending whistle a gap between the beat and the impact.
			music.gain.setTargetAtTime(0.4, t, 0.008);
			music.gain.setTargetAtTime(0.84, t + 0.13, 0.065);
			hiss(t, 0.15, { gain: 0.48, from: 5800, to: 650 });
			tone(t, pitch(39), 0.145, { type: 'sine', gain: 0.29, to: pitch(14), attack: 0.026, wet: 0.08 });
			tone(t, pitch(31), 0.155, { to: pitch(-5), gain: 0.48, cutoff: 2800, close: 480, attack: 0.018 });
		},
		strike: (t, { many = 0 }) => {
			diving = false;
			tone(t, 171, 0.44, { type: 'sine', gain: 0.67, to: 39, attack: 0.003 });
			tone(t, 322, 0.15, { gain: 0.28, to: 88, cutoff: 1900 });
			hiss(t, 0.21, { gain: 0.53, from: 4300, to: 590 });
			for (let i = 0; i < Math.min(4, many); i++) bell(t + 0.044 + i * 0.039, [19, 24, 27, 31][i], 0.16, 0.26, i % 2 ? -0.45 : 0.45);
		},
		turbo: (t) => {
			hiss(t, 0.7, { gain: 0.5, from: 400, to: 9000 });
			tone(t, 90, 0.9, { type: 'sine', gain: 0.7, to: 30 });
			[0, 7, 12, 19, 24].forEach((note, i) => tone(t + i * 0.03, pitch(12 + note), 0.9, { type: 'sawtooth', gain: 0.09, cutoff: 6000, close: 700, detune: 10, pan: (i - 2) / 4, wet: 0.4 }));
		},
		smash: (t, { chain }) => {
			const note = 24 + [0, 3, 5, 7, 10, 12, 15, 17, 19][Math.min(chain, 9) - 1];
			// Split the crack, impact and fragments in time so a chain leaves room for the tune.
			hiss(t, 0.115, { gain: 0.58, from: 4300, to: 620 });
			tone(t + 0.006, 155, 0.30, { type: 'sine', gain: 0.52, to: 39, attack: 0.003 });
			tone(t + 0.009, 310, 0.16, { gain: 0.22, to: 84, cutoff: 1600 });
			bell(t + 0.036, note, 0.19, 0.24, -0.42);
			bell(t + 0.083, note + 7, 0.15, 0.26, 0.42);
		},
		calm: (t) => tone(t, 900, 0.5, { type: 'sawtooth', gain: 0.12, to: 120, cutoff: 3000, close: 300 }),
		rise: (t) => {
			hiss(t, 1.2, { gain: 0.24, from: 500, to: 8000, swell: true });
			tone(t, pitch(0), 1.2, { type: 'sawtooth', gain: 0.1, to: pitch(24), cutoff: 1200, close: 5000, attack: 1.1, detune: 10 });
		},
		district: (t) => {
			hiss(t, 1.1, { gain: 0.34, from: 7000, to: 2500, type: 'highpass' });
			tone(t, 120, 0.6, { type: 'sine', gain: 0.6, to: 34 });
			[0, 7, 12, 15].forEach((note) => tone(t, pitch(12 + note), 0.7, { type: 'sawtooth', gain: 0.07, cutoff: 4200, close: 500, detune: 8, pan: (note - 8) / 14, wet: 0.3 }));
		},
		sprint: (t) => {
			// The sprint event precedes the music update, so anticipate its key change.
			const root = level === 4 ? 0 : 2;
			tone(t, 150, 0.42, { type: 'sine', gain: 0.48, to: 44 });
			hiss(t, 0.62, { gain: 0.23, from: 7600, to: 1700, type: 'highpass' });
			[0, 7, 12, 19, 24].forEach((note, i) => bell(t + i * 0.1, root + 12 + note, 0.2, i === 4 ? 0.6 : 0.32, (i - 2) * 0.23));
		},
		tick: (t) => tone(t, 1660, 0.05, { type: 'square', gain: 0.09 }),
		count: (t) => bell(t, 12, 0.3, 0.3),
		go: (t) => {
			bell(t, 24, 0.32, 0.55);
			hiss(t, 0.5, { gain: 0.2, from: 1000, to: 6000 });
		},
		over: (t) => {
			hiss(t, 1.2, { gain: 0.3, from: 6000, to: 1500, type: 'highpass' });
			[12, 7, 3, 0].forEach((note, i) => bell(t + i * 0.14, 12 + note, 0.28, 0.6));
		},
		best: (t) => [0, 3, 7, 12, 15, 19, 24].forEach((note, i) => bell(t + i * 0.08, 12 + note, 0.26, 0.45, (i - 3) * 0.15)),
		stamp: (t) => {
			tone(t, 130, 0.22, { type: 'sine', gain: 0.7, to: 40 });
			hiss(t, 0.09, { gain: 0.35, from: 1500, to: 500 });
		},
	};

	return {
		wake,
		near,
		isMuted: () => muted,
		play(name, detail = {}) {
			// A dive can hit several hazards on one beat. Give them a single impact.
			if (diving && (name === 'land' || name === 'smash')) return;
			if (ctx && effects[name]) effects[name](ctx.currentTime + 0.005, detail);
		},
		/** `now` is the layer 0..4; `pace` and `lean` drive the wind. */
		tickMusic(isRunning, now, pace = 0, lean = 0, turbo = false) {
			if (!ctx || ctx.state !== 'running') return;
			if (isRunning && !playing) stepIndex = 0;
			if (!isRunning) flying = diving = false;
		playing = isRunning;
			level = now;
			key = isRunning ? (level === 4 ? 2 : 0) + (turbo ? 5 : 0) : 0;
			const t = ctx.currentTime;
			wind.loud.gain.setTargetAtTime(isRunning ? 0.03 + pace * 0.07 + Math.abs(lean) * 0.08 : 0, t, 0.06);
			wind.band.frequency.setTargetAtTime(420 + pace * 900 + Math.abs(lean) * 700, t, 0.06);
			const sixteenth = 60 / (isRunning ? TEMPO[level] : 92) / 4;
			if (nextStep < t) nextStep = t + 0.05;
			while (nextStep < t + LOOKAHEAD) {
				playStep(nextStep, sixteenth);
				nextStep += sixteenth;
				stepIndex += 1;
			}
		},
		toggleMute() {
			muted = !muted;
			if (out) out.gain.value = muted ? 0 : 1;
			keep('muted', muted ? '1' : '');
			return muted;
		},
		rest() {
			if (ctx?.state === 'running') ctx.suspend();
		},
	};
}
