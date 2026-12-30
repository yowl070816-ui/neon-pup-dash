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
		out.connect(glue).connect(squeeze(-3, 20, 0.001, 0.08)).connect(headroom).connect(ctx.destination);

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
		if (playing || step % 2 === 0) tone(when, pitch(chord[ARP[step]] + 24), sixteenth * 1.8, { type: 'square', gain: 0.1, cutoff: 2200 + level * 800, close: 1000, bus: pump, pan: step % 4 < 2 ? -0.45 : 0.45, wet: 0.3 });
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
		if (low !== null) tone(when, pitch(root + low - 12), sixteenth * 1.5, { type: 'sawtooth', gain: 0.17, cutoff: 1700 + level * 350, close: 420, bus: pump });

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

	const effects = {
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
		/** A chord that climbs with the combo, and a pleased owl. */
		deliver: (t, { combo, perfect, side }) => {
			const lift = [0, 3, 5, 7, 10, 12, 12, 12][Math.min(combo, 8) - 1];
			if (perfect) {
				// Pop in the centre, then resolve the octave on the owl's side.
				tone(t, pitch(12 + lift), 0.19, { type: 'sine', gain: 0.32, to: pitch(lift) });
				bell(t, 24 + lift, 0.21, 0.28, -side * 0.25);
				bell(t + 0.058, 31 + lift, 0.19, 0.25);
				bell(t + 0.14, 36 + lift, 0.24, 0.48, side * 0.38);
				tone(t + 0.14, pitch(24 + lift), 0.42, { gain: 0.14, pan: side * 0.38 });
			} else {
				for (const note of [0, 7]) bell(t + (note ? 0.045 : 0), 12 + lift + note, 0.24, 0.45, side * 0.4);
				tone(t, pitch(lift), 0.3, { type: 'sawtooth', gain: 0.13, cutoff: 2400, close: 400, detune: 8 });
			}
			const reply = t + (perfect ? 0.21 : 0.10);
			for (const [late, long] of [[0, 0.10], [0.14, 0.24]]) tone(reply + late, 470, long, { type: 'sine', gain: 0.19, to: 390, attack: 0.03, pan: side * 0.6, wet: 0.3 });
		},
		short: (t, { side }) => {
			hiss(t, 0.14, { gain: 0.3, from: 1500, to: 400, pan: side * 0.5 });
			tone(t, 240, 0.2, { type: 'square', gain: 0.1, to: 120, cutoff: 1200, pan: side * 0.5 });
		},
		empty: (t) => [0, 0.09].forEach((late) => tone(t + late, 190, 0.07, { type: 'square', gain: 0.1, cutoff: 1100 })),
		missed: (t) => [0, -2, -5].forEach((note, i) => tone(t + i * 0.09, pitch(12 + note), 0.2, { type: 'square', gain: 0.13, cutoff: 1500 })),
		close: (t) => {
			hiss(t, 0.28, { gain: 0.42, from: 5200, to: 700 });
			bell(t + 0.04, 36, 0.12, 0.25);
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
		isMuted: () => muted,
		play(name, detail = {}) {
			if (ctx && effects[name]) effects[name](ctx.currentTime + 0.005, detail);
		},
		/** `now` is the layer 0..4; `pace` and `lean` drive the wind. */
		tickMusic(isRunning, now, pace = 0, lean = 0, turbo = false) {
			if (!ctx || ctx.state !== 'running') return;
			if (isRunning && !playing) stepIndex = 0;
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
