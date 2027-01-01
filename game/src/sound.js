// Every sound is synthesised here: procedural street/sky convolution reverb, spatial Doppler pass-bys,
// physical hoverboard/wet-road/turbo beds, mass-weighted smashes, 5-tier adaptive music with ducking, and a -1 dBFS limiter.
import { keep, recall } from './memory.js';

const LOOKAHEAD = 0.18;
const TEMPO = [114, 122, 130, 138, 150];
const HEAVY_KINDS = new Set(['truck', 'cart']);
const MEDIUM_KINDS = new Set(['high', 'crab', 'steamer', 'claw', 'roller']);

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

/** Deterministic LCG for artifact-free procedural impulse responses. */
function makePrng(seed) {
	let s = seed >>> 0;
	return () => {
		s = (Math.imul(1664525, s) + 1013904223) >>> 0;
		return (s / 0xffffffff) * 2 - 1;
	};
}

/** Narrow wet-neon street IR: alternating L/R shopfront wall early reflections (~12.4 m alley) + frequency-damped ~0.95 s tail. */
function buildStreetIR(ctx, duration = 0.95) {
	const sr = ctx.sampleRate;
	const length = Math.max(1, Math.floor(sr * duration));
	const buf = ctx.createBuffer(2, length, sr);
	const left = buf.getChannelData(0);
	const right = buf.getChannelData(1);
	const rand = makePrng(0x51a7c3);

	// Wet asphalt ground reflection + alternating shop wall reflections (x = +-6.2 m, c = 343 m/s).
	const taps = [
		[0.0095, 0.36, 0.36],
		[0.0182, 0.68, 0.20],
		[0.0218, 0.22, 0.64],
		[0.0365, 0.16, 0.48],
		[0.0410, 0.45, 0.15],
		[0.0558, 0.34, 0.14],
		[0.0622, 0.12, 0.31],
		[0.0775, 0.11, 0.22],
		[0.0852, 0.20, 0.10],
		[0.1040, 0.14, 0.14],
	];
	for (const [delay, gl, gr] of taps) {
		const idx = Math.floor(delay * sr);
		if (idx < length - 2) {
			left[idx] += gl;
			left[idx + 1] += gl * 0.42;
			right[idx] += gr;
			right[idx + 1] += gr * 0.42;
		}
	}

	// Late diffuse tail with progressive high-frequency absorption (highs decay ~3x faster than low-mids).
	let lpL = 0, lpR = 0;
	const tailStart = Math.floor(0.032 * sr);
	for (let i = tailStart; i < length; i++) {
		const t = i / sr;
		const env = Math.exp(-7.2 * t) * Math.min(1, (i - tailStart) / (sr * 0.025));
		const alpha = 0.05 + 0.48 * Math.exp(-3.8 * t);
		lpL += alpha * (rand() - lpL);
		lpR += alpha * (rand() - lpR);
		left[i] += lpL * env * 0.42;
		right[i] += lpR * env * 0.42;
	}

	normalizeIR(left, right, 0.24);
	return buf;
}

/** Wide open-sky IR for Owl Lift flight: sparse distant rooftop echoes and a broader, airier ~1.7 s tail. */
function buildSkyIR(ctx, duration = 1.75) {
	const sr = ctx.sampleRate;
	const length = Math.max(1, Math.floor(sr * duration));
	const buf = ctx.createBuffer(2, length, sr);
	const left = buf.getChannelData(0);
	const right = buf.getChannelData(1);
	const rand = makePrng(0x9e3779);

	const taps = [
		[0.058, 0.34, 0.16],
		[0.094, 0.15, 0.32],
		[0.142, 0.25, 0.13],
		[0.196, 0.12, 0.22],
	];
	for (const [delay, gl, gr] of taps) {
		const idx = Math.floor(delay * sr);
		if (idx < length - 2) {
			left[idx] += gl;
			right[idx] += gr;
		}
	}

	let lpL = 0, lpR = 0;
	const tailStart = Math.floor(0.05 * sr);
	for (let i = tailStart; i < length; i++) {
		const t = i / sr;
		const env = Math.exp(-2.8 * t) * Math.min(1, (i - tailStart) / (sr * 0.08));
		const alpha = 0.18 + 0.56 * Math.exp(-1.5 * t);
		lpL += alpha * (rand() - lpL);
		lpR += alpha * (rand() - lpR);
		left[i] += lpL * env * 0.42;
		right[i] += lpR * env * 0.42;
	}

	normalizeIR(left, right, 0.22);
	return buf;
}

function normalizeIR(left, right, targetRms) {
	let sum = 0;
	for (let i = 0; i < left.length; i++) sum += left[i] * left[i] + right[i] * right[i];
	const rms = Math.sqrt(sum / (left.length * 2)) || 1;
	const scale = targetRms / rms;
	for (let i = 0; i < left.length; i++) {
		left[i] *= scale;
		right[i] *= scale;
	}
}

const MUSIC_GAIN = 0.5;

export function createSound(externalCtx = null) {
	let ctx = null;
	let mix, sfxBus, out, music, musicDuck, musicEchoDuck, musicRoomDuck, pump, tint, echo, reverbSend, streetSend, skySend, noise;
	let wind, hover, spray, flame;
	let muted = externalCtx ? false : recall('muted') === '1';
	let calmMode = Boolean(globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
	let playing = false;
	let flying = false, diving = false;
	let stepIndex = 0;
	let nextStep = 0;
	let level = 0;
	let key = 0;
	let lastPassBy = -1;
	let lastBounce = -1;

	function wake() {
		if (ctx) {
			if (!externalCtx && ctx.state !== 'running') ctx.resume();
			return;
		}
		if (externalCtx) {
			ctx = externalCtx;
		} else {
			const Context = globalThis.AudioContext ?? globalThis.webkitAudioContext;
			if (!Context) return;
			ctx = new Context();
		}

		// Master chain: mix -> glue -> brickwall limiter -> headroom -> soft ceiling (<= -1.3 dBFS) -> final mute gate -> destination.
		// Placing the mute gate last guarantees mathematically exact 0.000000 silence when muted.
		mix = ctx.createGain();
		out = ctx.createGain();
		out.gain.value = muted ? 0 : 1;

		const glue = squeeze(-18, 3, 0.006, 0.16);
		const limiter = squeeze(-4, 20, 0.001, 0.06);
		const headroom = ctx.createGain();
		headroom.gain.value = 1.1;
		const ceiling = ctx.createWaveShaper();
		ceiling.curve = Float32Array.from({ length: 2049 }, (_, i) => {
			const x = i / 1024 - 1;
			const abs = Math.abs(x);
			if (abs <= 0.68) return x;
			// Softly saturate above 0.68 and strictly asymptote below 0.86 (-1.31 dBFS < -1.0 dBFS).
			return Math.sign(x) * (0.68 + 0.175 * Math.tanh((abs - 0.68) / 0.175));
		});
		mix.connect(glue).connect(limiter).connect(headroom).connect(ceiling).connect(out).connect(ctx.destination);

		// Adaptive music bus with automatic SFX ducking.
		music = ctx.createGain();
		music.gain.value = MUSIC_GAIN;
		musicDuck = ctx.createGain();
		musicDuck.gain.value = 1;
		musicEchoDuck = ctx.createGain();
		musicEchoDuck.gain.value = 1;
		musicRoomDuck = ctx.createGain();
		musicRoomDuck.gain.value = 1;
		pump = ctx.createGain();
		tint = sieve('lowpass', 16000);
		pump.connect(tint).connect(music).connect(musicDuck).connect(mix);

		// Dedicated SFX bus so gameplay cues cut clearly above music and continuous physical beds.
		sfxBus = ctx.createGain();
		sfxBus.gain.value = 1.28;
		sfxBus.connect(mix);

		// Subtle rhythmic slap delay for neon synths & bells.
		echo = ctx.createGain();
		musicEchoDuck.connect(echo);
		const delay = ctx.createDelay(1);
		const again = ctx.createGain();
		const soft = sieve('lowpass', 3000);
		delay.delayTime.value = 0.34;
		again.gain.value = 0.30;
		echo.connect(delay).connect(soft).connect(again).connect(delay);
		soft.connect(mix);

		// Procedural convolution reverb: narrow wet street IR crossfading to open sky IR when flying.
		reverbSend = ctx.createGain();
		musicRoomDuck.connect(reverbSend);
		streetSend = ctx.createGain();
		skySend = ctx.createGain();
		streetSend.gain.value = 0.52;
		skySend.gain.value = 0.05;
		const reverbHp = sieve('highpass', 180);
		reverbHp.connect(mix);

		if (ctx.createConvolver) {
			const streetRev = ctx.createConvolver();
			streetRev.buffer = buildStreetIR(ctx, 0.95);
			const skyRev = ctx.createConvolver();
			skyRev.buffer = buildSkyIR(ctx, 1.75);
			reverbSend.connect(streetSend).connect(streetRev).connect(reverbHp);
			reverbSend.connect(skySend).connect(skyRev).connect(reverbHp);
		} else {
			reverbSend.connect(echo);
		}

		// Deterministic noise buffer shared by continuous beds and transient effects.
		noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
		const data = noise.getChannelData(0);
		const rand = makePrng(0x27d4eb2d);
		for (let i = 0; i < data.length; i++) data[i] = rand();

		// Continuous layer 1: airy street wind.
		const air = ctx.createBufferSource();
		air.buffer = noise;
		air.loop = true;
		const airBand = sieve('bandpass', 420);
		airBand.Q.value = 0.8;
		const airLoud = ctx.createGain();
		airLoud.gain.value = 0;
		air.connect(airBand).connect(airLoud).connect(mix);
		air.start(0);
		wind = { band: airBand, loud: airLoud };

		// Continuous layer 2: hoverboard electric hum (speed, lean, and height responsive).
		const hoverOsc = ctx.createOscillator();
		const hoverSub = ctx.createOscillator();
		hoverOsc.type = 'triangle';
		hoverSub.type = 'sine';
		hoverOsc.frequency.value = 96;
		hoverSub.frequency.value = 48;
		const hoverFilter = sieve('lowpass', 320);
		const hoverGain = ctx.createGain();
		hoverGain.gain.value = 0;
		const hoverSubGain = ctx.createGain();
		hoverSubGain.gain.value = 0.55;
		hoverOsc.connect(hoverFilter);
		hoverSub.connect(hoverSubGain).connect(hoverFilter);
		hoverFilter.connect(hoverGain).connect(mix);
		hoverOsc.start(0);
		hoverSub.start(0);
		hover = { osc: hoverOsc, sub: hoverSub, filter: hoverFilter, gain: hoverGain };

		// Continuous layer 3: wet-road spray (tracks speed & carving lean, fades to 0 when jumping/aloft).
		const spraySrc = ctx.createBufferSource();
		spraySrc.buffer = noise;
		spraySrc.loop = true;
		const sprayBand = sieve('bandpass', 1800);
		sprayBand.Q.value = 0.72;
		const sprayGain = ctx.createGain();
		sprayGain.gain.value = 0;
		spraySrc.connect(sprayBand).connect(sprayGain).connect(mix);
		spraySrc.start(0, 0.37);
		spray = { band: sprayBand, gain: sprayGain };

		// Continuous layer 4: turbo flame roar (deep combustion rumble + jet band + sub pulse).
		const flameSrc = ctx.createBufferSource();
		flameSrc.buffer = noise;
		flameSrc.loop = true;
		const flameLow = sieve('lowpass', 250);
		const flameMid = sieve('bandpass', 820);
		flameMid.Q.value = 0.65;
		const flameLowGain = ctx.createGain();
		const flameMidGain = ctx.createGain();
		flameLowGain.gain.value = 0.52;
		flameMidGain.gain.value = 0.78;
		const flameOsc = ctx.createOscillator();
		flameOsc.type = 'triangle';
		flameOsc.frequency.value = 56;
		const flameOscFilter = sieve('lowpass', 180);
		const flameOscGain = ctx.createGain();
		flameOscGain.gain.value = 0.28;
		const flameMaster = ctx.createGain();
		flameMaster.gain.value = 0;
		flameSrc.connect(flameLow).connect(flameLowGain).connect(flameMaster);
		flameSrc.connect(flameMid).connect(flameMidGain).connect(flameMaster);
		flameOsc.connect(flameOscFilter).connect(flameOscGain).connect(flameMaster);
		flameMaster.connect(mix);
		const flameRevSend = ctx.createGain();
		flameRevSend.gain.value = 0.22;
		flameMaster.connect(flameRevSend).connect(reverbSend);
		flameSrc.start(0, 0.91);
		flameOsc.start(0);
		flame = { low: flameLow, mid: flameMid, osc: flameOsc, gain: flameMaster };
	}

	function squeeze(threshold, ratio, attack, release) {
		const node = ctx.createDynamicsCompressor();
		Object.entries({ threshold, ratio, attack, release, knee: ratio > 10 ? 0 : 12 }).forEach(([name, value]) => (node[name].value = value));
		return node;
	}

	function sieve(type, from, when = 0, to = from, length = 1) {
		const filter = ctx.createBiquadFilter();
		filter.type = type;
		filter.frequency.setValueAtTime(Math.max(20, from), when);
		if (to !== from) filter.frequency.exponentialRampToValueAtTime(Math.max(20, to), when + length);
		return filter;
	}

	const pitch = (semitones) => 110 * 2 ** ((semitones + key) / 12);

	/** Smoothly duck adaptive music (dry + echo + reverb sends) when major SFX play so impacts cut through without clipping. */
	function duck(when, depth = 0.46, hold = 0.08, release = 0.34) {
		if (!musicDuck) return;
		for (const node of [musicDuck, musicEchoDuck, musicRoomDuck]) {
			const g = node.gain;
			g.cancelScheduledValues(when);
			g.setTargetAtTime(Math.max(depth, 0.2), when, 0.006);
			g.setTargetAtTime(1, when + 0.02 + hold, Math.max(0.04, release * 0.55));
		}
	}

	function place(node, bus, pan, wet, room = 0) {
		let last = node;
		if (pan && ctx.createStereoPanner) {
			last = ctx.createStereoPanner();
			last.pan.value = Math.max(-1, Math.min(1, pan));
			node.connect(last);
		}
		last.connect(bus);
		const isMusic = bus === pump || bus === music;
		const sendScale = isMusic ? MUSIC_GAIN : 1;
		if (wet) {
			const share = ctx.createGain();
			share.gain.value = wet * sendScale;
			last.connect(share).connect(isMusic ? musicEchoDuck : echo);
		}
		if (room) {
			const share = ctx.createGain();
			share.gain.value = room * sendScale;
			last.connect(share).connect(isMusic ? musicRoomDuck : reverbSend);
		}
	}

	function tone(when, freq, length, { type = 'triangle', gain = 0.2, to = freq, bus = sfxBus, cutoff = 7000, close = cutoff, attack = 0.005, detune = 0, pan = 0, wet = 0, room = 0 } = {}) {
		const amp = ctx.createGain();
		const filter = sieve('lowpass', cutoff, when, close, length);
		amp.gain.setValueAtTime(0.0001, when);
		amp.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), when + attack);
		amp.gain.exponentialRampToValueAtTime(0.0001, when + length);
		for (const cents of detune ? [-detune, detune] : [0]) {
			const osc = ctx.createOscillator();
			osc.type = type;
			osc.detune.value = cents;
			osc.frequency.setValueAtTime(Math.max(20, freq), when);
			if (to !== freq) osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), when + length);
			osc.connect(filter);
			osc.start(when);
			osc.stop(when + length + 0.02);
		}
		filter.connect(amp);
		place(amp, bus, pan, wet, room);
	}

	function bell(when, note, gain, length = 0.3, pan = 0, room = 0.16) {
		tone(when, pitch(note), length, { gain, pan, wet: 0.22, room });
		tone(when, pitch(note) * 3, length * 0.35, { type: 'sine', gain: gain * 0.35, pan, room: room * 0.5 });
	}

	function hiss(when, length, { gain = 0.2, from = 4000, to = from, type = 'bandpass', bus = sfxBus, pan = 0, swell = false, room = 0, q = 1 } = {}) {
		const source = ctx.createBufferSource();
		source.buffer = noise;
		source.loop = true;
		const filter = sieve(type, from, when, to, length);
		filter.Q.value = q;
		const amp = ctx.createGain();
		amp.gain.setValueAtTime(0.0001, when);
		if (swell) amp.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), when + Math.max(0.01, length - 0.03));
		else amp.gain.linearRampToValueAtTime(Math.max(0.0002, gain), when + 0.002);
		amp.gain.exponentialRampToValueAtTime(0.0001, when + length);
		source.connect(filter).connect(amp);
		place(amp, bus, pan, 0, room);
		source.start(when, (when * 1.73) % 1.0);
		source.stop(when + length + 0.02);
	}

	function playStep(when, sixteenth) {
		const step = stepIndex % 16;
		const bar = Math.floor(stepIndex / 16);
		const root = ROOTS[bar % 4];
		const triad = TRIADS[bar % 4];
		const chord = [...triad, triad[0] + 12, triad[1] + 12];

		// Warm chord pad (opens brighter and airier with district tier).
		if (step === 0) {
			for (const note of triad) {
				tone(when, pitch(note + 12), sixteenth * 15, {
					type: 'sawtooth', gain: playing ? 0.072 + level * 0.006 : 0.085,
					cutoff: 1050 + level * 380, attack: 0.12, detune: 9, bus: pump, pan: note / 14, room: flying ? 0.28 : 0.12,
				});
			}
		}
		if ((playing && !flying) || step % 2 === 0) {
			tone(when, pitch(chord[ARP[step]] + 24), sixteenth * 1.8, {
				type: 'square', gain: 0.095 + level * 0.006, cutoff: 2100 + level * 820, close: 1000,
				bus: pump, pan: step % 4 < 2 ? -0.45 : 0.45, wet: 0.28, room: flying ? 0.26 : 0.10,
			});
		}
		if (!playing) return;

		// Kick on 4-on-the-floor, plus driving pickup kick at tier 3+.
		if (step % 4 === 0 || (level >= 3 && step === 14)) {
			const pickup = step === 14;
			tone(when, pickup ? 120 : 138, pickup ? 0.12 : 0.17, { type: 'sine', gain: pickup ? 0.48 : 0.72, to: 42, bus: music, attack: 0.002 });
			hiss(when, 0.012, { gain: pickup ? 0.16 : 0.25, from: 3500, bus: music });
			if (!pickup) {
				pump.gain.setValueAtTime(0.45, when);
				pump.gain.linearRampToValueAtTime(1, when + sixteenth * 2.6);
			}
		}
		// Snare on 2 & 4 with street room tail.
		if (step % 8 === 4) {
			hiss(when, 0.17, { gain: 0.48 + level * 0.02, from: 1900 + level * 140, to: 1450, bus: music, room: 0.16 });
			tone(when, 232, 0.09, { gain: 0.3, to: 148, bus: music });
		}
		// Bar-4 fill.
		if (bar % 4 === 3 && step >= 13) hiss(when, 0.08, { gain: 0.2 + (step - 12) * 0.07, from: 2300, bus: music, room: 0.12 });

		// Hats scale smoothly across tiers 0..4.
		if (step % 4 === 2) hiss(when, 0.09, { gain: 0.24, from: 8000, type: 'highpass', bus: pump, pan: 0.22 });
		else if (level >= 1) hiss(when, 0.032, { gain: (step % 2 ? 0.085 : 0.125) + (level >= 3 ? 0.03 : 0), from: 9400, type: 'highpass', bus: pump, pan: -0.22 });

		// Bassline gains harmonic drive at tier 2+.
		const low = BASS[step];
		if (low !== null && (!flying || step % 4 === 0)) {
			tone(when, pitch(root + low - 12), sixteenth * 1.5, { type: 'sawtooth', gain: 0.17 + level * 0.008, cutoff: 1650 + level * 380, close: 420, bus: pump });
		}

		// Tier 2+: syncopated neon counter-pluck.
		if (level >= 2 && (step === 3 || step === 11)) {
			tone(when, pitch(triad[2] + 24), sixteenth * 1.3, { type: 'triangle', gain: 0.11, cutoff: 3600, close: 1200, bus: pump, pan: step === 3 ? -0.52 : 0.52, room: 0.18 });
		}

		// Tier 3+: energetic chord stab on beat 3.
		if (level >= 3 && step === 8) {
			for (const note of triad) tone(when, pitch(note + 24), sixteenth * 1.4, { type: 'sawtooth', gain: 0.055, cutoff: 4200, close: 1200, bus: pump, pan: (note - 2) / 10, room: 0.16 });
		}

		// Tier 4 (Final Sprint): offbeat synth pulse + rushing double-time hats.
		if (level === 4 && step % 4 === 2) {
			const pan = step % 8 === 2 ? -0.58 : 0.58;
			tone(when, pitch(root + 12), sixteenth * 2, { type: 'sawtooth', gain: 0.18, cutoff: 1900, close: 460, bus: pump, pan });
			hiss(when + sixteenth * 1.5, 0.045, { gain: 0.15, from: 7200, type: 'highpass', pan, bus: pump });
		}

		const note = TUNE[bar % 8][step];
		if (note === null) return;
		tone(when, pitch(note + 24), sixteenth * 2.7, {
			type: level >= 1 ? 'sawtooth' : 'triangle', gain: level >= 1 ? 0.2 : 0.28,
			cutoff: 4200 + level * 900, close: 1700, detune: 7, bus: pump, wet: 0.30, room: flying ? 0.28 : 0.14,
		});
		if (level >= 2) tone(when, pitch(note + 12), sixteenth * 2.4, { type: 'square', gain: 0.088, cutoff: 2600, bus: pump });
		if (level >= 3) tone(when, pitch(note + 36), sixteenth * 1.6, { gain: 0.095 + (level === 4 ? 0.025 : 0), bus: pump, pan: 0.32, wet: 0.34, room: 0.22 });
	}

	/** Spatial pass-by with stereo pan sweep, distance envelope, and subtle Doppler pitch shift. */
	function passBy(kind, side = 1, speed = 28, at = null) {
		if (!ctx) return;
		const t = at ?? (ctx.currentTime + 0.005);
		if (t - lastPassBy < 0.16) return;
		lastPassBy = t;

		const calmScale = calmMode ? 0.45 : 1;
		const dir = side >= 0 ? 1 : -1;
		const speedScale = Math.max(0.75, Math.min(1.45, speed / 30));
		const dur = (kind === 'heavy' ? 0.44 : kind === 'shop' ? 0.34 : 0.38) / Math.sqrt(speedScale);
		const peak = t + dur * 0.46;

		// Pan widens outward as the object whips past the ears.
		const panner = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
		if (panner) {
			panner.pan.setValueAtTime(dir * 0.38, t);
			panner.pan.linearRampToValueAtTime(dir * 0.92, peak);
			panner.pan.linearRampToValueAtTime(dir * 0.72, t + dur);
			panner.connect(mix);
			const rev = ctx.createGain();
			rev.gain.value = 0.26;
			panner.connect(rev).connect(reverbSend);
		}
		const target = panner ?? mix;

		// Filtered air whoosh with Doppler frequency drop (+11% -> -11%).
		const whoosh = ctx.createBufferSource();
		whoosh.buffer = noise;
		whoosh.loop = true;
		const fStart = kind === 'heavy' ? 980 : kind === 'owl' ? 1320 : kind === 'shop' ? 1050 : 1780;
		const fEnd = fStart * 0.56;
		const band = sieve('bandpass', fStart * speedScale, t, fEnd * speedScale, dur);
		band.Q.value = kind === 'shop' ? 1.1 : 0.9;
		const env = ctx.createGain();
		const airGain = (kind === 'heavy' ? 0.18 : kind === 'hazard' ? 0.13 : kind === 'owl' ? 0.08 : 0.055) * calmScale;
		env.gain.setValueAtTime(0.0001, t);
		env.gain.exponentialRampToValueAtTime(Math.max(0.0002, airGain), peak);
		env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
		whoosh.connect(band).connect(env).connect(target);
		whoosh.start(t, (t * 2.13) % 1.0);
		whoosh.stop(t + dur + 0.02);

		// Subtle Doppler body pitch drop (engine/neon hum/lantern shimmer + 420Hz overtone for phone speakers).
		if (kind !== 'shop') {
			const osc = ctx.createOscillator();
			osc.type = kind === 'owl' ? 'sine' : 'triangle';
			const f0 = (kind === 'heavy' ? 185 : kind === 'owl' ? 620 : 340) * (0.94 + speedScale * 0.08);
			osc.frequency.setValueAtTime(f0 * 1.10, t);
			osc.frequency.exponentialRampToValueAtTime(f0 * 0.88, t + dur);
			const lp = sieve('lowpass', kind === 'heavy' ? 980 : 1800, t);
			const amp = ctx.createGain();
			const bodyGain = (kind === 'heavy' ? 0.11 : kind === 'owl' ? 0.045 : 0.055) * calmScale;
			amp.gain.setValueAtTime(0.0001, t);
			amp.gain.exponentialRampToValueAtTime(Math.max(0.0002, bodyGain), peak);
			amp.gain.exponentialRampToValueAtTime(0.0001, t + dur);
			osc.connect(lp).connect(amp).connect(target);
			osc.start(t);
			osc.stop(t + dur + 0.02);
			if (kind === 'heavy') {
				const mid = ctx.createOscillator();
				mid.type = 'sawtooth';
				mid.frequency.setValueAtTime(480 * speedScale, t);
				mid.frequency.exponentialRampToValueAtTime(340 * speedScale, t + dur);
				const midBp = sieve('bandpass', 620, t, 420, dur);
				const midAmp = ctx.createGain();
				midAmp.gain.setValueAtTime(0.0001, t);
				midAmp.gain.exponentialRampToValueAtTime(Math.max(0.0002, 0.095 * calmScale), peak);
				midAmp.gain.exponentialRampToValueAtTime(0.0001, t + dur);
				mid.connect(midBp).connect(midAmp).connect(target);
				mid.start(t);
				mid.stop(t + dur + 0.02);
			}
		}
	}

	// Brief directional calls leave a pause before the jump or slide.
	function near(kind, side = 0, at = null) {
		if (!ctx) return;
		const t = at ?? (ctx.currentTime + 0.005);
		const pan = Math.max(-1, Math.min(1, side)) * 0.45;
		if (kind === 'steamer') {
			tone(t, 640, 0.16, { gain: 0.072, to: 960, attack: 0.04, pan, room: 0.22 });
			hiss(t, 0.15, { gain: 0.085, from: 920, to: 2200, pan, room: 0.20 });
			tone(t + 0.135, 265, 0.18, { gain: 0.115, to: 138, pan, room: 0.24 });
			tone(t + 0.135, 590, 0.08, { gain: 0.048, to: 420, pan });
		} else if (kind === 'crab') {
			for (const i of [0, 1]) {
				const snap = t + i * 0.112;
				hiss(snap, 0.055, { gain: 0.17, from: 3100, to: 1500, pan, room: 0.22 });
				tone(snap, 1270 - i * 260, 0.066, { gain: 0.092, to: 640, attack: 0.002, pan, room: 0.18 });
			}
		} else if (kind === 'claw') {
			tone(t, 980, 0.33, { type: 'sawtooth', gain: 0.055, to: 260, cutoff: 1800, close: 640, attack: 0.065, pan, room: 0.24 });
			tone(t + 0.085, 360, 0.23, { gain: 0.046, to: 112, attack: 0.075, pan, room: 0.20 });
		} else if (kind === 'roller') {
			for (let i = 0; i < 5; i++) {
				const beat = t + i * (0.086 - i * 0.005);
				tone(beat, 128 + 16 * i, 0.14, { gain: 0.026 + i * 0.018, to: 88, pan, room: 0.16 });
				hiss(beat, 0.105, { gain: 0.025 + i * 0.016, from: 550 + i * 180, to: 360, pan, room: 0.14 });
			}
		}
	}

	const effects = {
		near: (t, { kind, side }) => near(kind, side, t),
		swerve: (t, { side }) => hiss(t, 0.15, { gain: 0.28, from: 700, to: 2600, pan: side * 0.55, room: 0.18 }),
		jump: (t, { ramp }) => {
			tone(t, 250, ramp ? 0.5 : 0.24, { gain: 0.24, to: ramp ? 1600 : 820, room: ramp ? 0.30 : 0.18 });
			hiss(t, 0.2, { gain: 0.14, from: 900, to: 4200, room: 0.20 });
		},
		slide: (t) => {
			hiss(t, 0.42, { gain: 0.46, from: 3600, to: 600, room: 0.22 });
			tone(t, 420, 0.24, { type: 'sawtooth', gain: 0.12, to: 130, cutoff: 1600, room: 0.15 });
		},
		land: (t) => {
			tone(t, 150, 0.12, { type: 'sine', gain: 0.36, to: 58, room: 0.20 });
			// Mid-range hoverboard deck slap so landings read cleanly on phone micro-speakers (>300 Hz).
			tone(t, 440, 0.085, { type: 'triangle', gain: 0.22, to: 210, cutoff: 1400, attack: 0.002, room: 0.16 });
			hiss(t, 0.10, { gain: 0.22, from: 1450, to: 540, room: 0.22 });
		},
		power: (t, { power }) => {
			if (power === 'magnet') {
				for (const s of [-1, 1]) tone(t, pitch(31 + s * 12), 0.28, { to: pitch(31), gain: 0.16, pan: s * 0.45, attack: 0.045, room: 0.22 });
				bell(t + 0.2, 43, 0.16, 0.24, 0, 0.26);
			} else if (power === 'shield') {
				tone(t, pitch(24), 0.19, { to: pitch(12), gain: 0.31, type: 'sine', room: 0.24 });
				for (const note of [19, 26, 38]) bell(t + 0.03, note, 0.16, 0.46, 0, 0.28);
			} else if (power === 'double') {
				for (const i of [0, 1]) {
					bell(t + i * 0.125, 27 + i * 5, 0.15, 0.24, 0, 0.24);
					bell(t + i * 0.125, 34 + i * 5, 0.17, 0.32, 0, 0.26);
				}
			}
		},
		shielded: (t) => {
			duck(t, 0.42, 0.10, 0.34);
			hiss(t, 0.18, { from: 6200, to: 950, gain: 0.31, room: 0.32 });
			tone(t, 190, 0.16, { to: 65, gain: 0.28, room: 0.24 });
			[43, 36, 31, 24].forEach((note, i) => bell(t + i * 0.036, note, 0.15, 0.16, i % 2 ? 0.42 : -0.42, 0.26));
		},
		powerOff: (t) => {
			tone(t, pitch(31), 0.22, { type: 'sine', gain: 0.09, to: pitch(19), attack: 0.02, room: 0.14 });
		},
		catch: (t, { boxes, rush, spare, sky, row = 1, full }) => {
			if (sky) {
				const step = Math.max(0, row - 1);
				const note = 19 + Math.floor(step / 7) * 12 + [0, 1, 3, 5, 6, 8, 10][step % 7];
				bell(t, note, 0.16, 0.18, step % 2 ? 0.18 : -0.18, 0.34);
				if (full) [31, 36, 39, 43].forEach((n, i) => bell(t + 0.07 + i * 0.056, n, 0.15, 0.32, 0, 0.36));
				return;
			}
			if (rush) {
				[0, 7, 12, 19, 24].forEach((note, i) => bell(t + i * 0.045, 24 + note, 0.2, 0.34, i % 2 ? 0.3 : -0.3, 0.26));
				hiss(t, 0.35, { gain: 0.16, from: 2500, to: 9000, room: 0.22 });
			} else bell(t, 24 + [0, 3, 7, 10, 12][Math.max(0, Math.min(4, (boxes ?? 1) - 1))] + (spare ? 3 : 0), 0.15, 0.2, 0, 0.16);
		},
		throw: (t, { side }) => {
			hiss(t, 0.2, { gain: 0.34, from: 1100, to: 5200, pan: side * 0.35, room: 0.22 });
			tone(t, 380, 0.16, { gain: 0.16, to: 980, pan: side * 0.35, room: 0.18 });
		},
		beat: (t, { beat, side = 0, fed = 0 }) => {
			const lvl = fed >= 6 ? 0.55 : 1;
			const pan = side * 0.45;
			if (beat < 3) {
				const note = beat === 1 ? 24 : 27;
				tone(t, pitch(note), 0.045, { type: 'triangle', gain: 0.095 * lvl, to: pitch(note - 5), cutoff: 2800, attack: 0.002, pan, room: 0.10 });
				hiss(t, 0.014, { gain: 0.045 * lvl, from: 3200, pan });
			} else {
				tone(t, pitch(36), 0.13, { type: 'sine', gain: 0.13 * lvl, attack: 0.002, pan, wet: 0.15, room: 0.20 });
				tone(t, pitch(43), 0.085, { type: 'sine', gain: 0.055 * lvl, attack: 0.002, pan });
			}
		},
		deliver: (t, { combo, perfect, side, full, off = null }) => {
			duck(t, 0.52, 0.05, 0.22);
			const lift = [0, 3, 5, 7, 10, 12, 12, 12][Math.max(0, Math.min(combo ?? 1, 8) - 1)];
			if (perfect) {
				tone(t, pitch(12 + lift), 0.20, { type: 'sine', gain: 0.38, to: pitch(lift), room: 0.22 });
				bell(t, 24 + lift, 0.28, 0.30, -side * 0.25, 0.24);
				bell(t + 0.058, 31 + lift, 0.26, 0.28, 0, 0.24);
				bell(t + 0.14, 36 + lift, 0.32, 0.48, side * 0.38, 0.30);
				tone(t + 0.14, pitch(24 + lift), 0.42, { gain: 0.20, pan: side * 0.38, room: 0.24 });
			} else {
				const early = off !== null && off > 0;
				const late = off !== null && off < 0;
				const step = early ? 0.028 : late ? 0.068 : 0.045;
				const length = early ? 0.36 : late ? 0.48 : 0.45;
				const cutoff = early ? 3000 : late ? 1750 : 2400;
				bell(t, 12 + lift, 0.32, length, side * 0.4, 0.22);
				bell(t + step, 19 + lift, late ? 0.27 : 0.32, length, side * 0.4, 0.22);
				tone(t, pitch(lift), 0.3, { type: 'sawtooth', gain: 0.18, cutoff, close: 400, detune: 8, room: 0.16 });
			}
			if (full) [0, 7, 12].forEach((note, i) => bell(t + 0.16 + i * 0.05, 36 + note, 0.18, 0.34, (i - 1) * 0.35, 0.28));
			const reply = t + (perfect ? 0.21 : 0.10);
			for (const [late, long] of [[0, 0.10], [0.14, 0.24]]) tone(reply + late, 470, long, { type: 'sine', gain: 0.24, to: 390, attack: 0.03, pan: side * 0.62, wet: 0.22, room: 0.34 });
		},
		stall: (t, { stall, side = 0, perfect = false }) => {
			const pan = side * 0.58;
			const lift = perfect ? 1.18 : 1;
			const at = t + 0.07;
			if (stall === 'window') {
				[36, 43].forEach((note, i) => tone(at + i * 0.055, pitch(note), 0.11, { type: 'sine', gain: 0.05 * lift, attack: 0.004, pan, wet: 0.16, room: 0.26 }));
			} else if (stall === 'noodles') {
				hiss(at, 0.15, { gain: 0.07 * lift, from: 1800, to: 3200, pan, room: 0.22 });
			} else if (stall === 'nest') {
				hiss(at, 0.085, { gain: 0.048 * lift, from: 4200, to: 2600, pan, room: 0.20 });
				tone(at + 0.02, 920, 0.065, { type: 'sine', gain: 0.045 * lift, to: 1320, attack: 0.004, pan, room: 0.22 });
			} else if (stall === 'tea') {
				[420, 540, 660].forEach((freq, i) => tone(at + i * 0.04, freq, 0.042, { type: 'sine', gain: 0.06 * lift, to: freq * 1.7, attack: 0.003, pan, room: 0.22 }));
			} else if (stall === 'arcade') {
				[24, 31, 36].forEach((note, i) => tone(at + i * 0.034, pitch(note), 0.036, { type: 'square', gain: 0.042 * lift, cutoff: 3000, attack: 0.002, pan, room: 0.20 }));
			} else if (stall === 'lantern') {
				tone(at, pitch(31), 0.18, { type: 'sine', gain: 0.055 * lift, attack: 0.025, pan, wet: 0.20, room: 0.30 });
			} else if (stall === 'pagoda') {
				[40, 45, 48].forEach((note, i) => tone(at + i * 0.045, pitch(note), 0.17, { type: 'sine', gain: 0.046 * lift, attack: 0.003, pan, wet: 0.20, room: 0.32 }));
			} else if (stall === 'letterbox') {
				[0, 0.048].forEach((delay) => hiss(at + delay, 0.045, { gain: 0.06 * lift, from: 2900, to: 1400, pan, room: 0.22 }));
			}
		},
		short: (t, { side }) => {
			hiss(t, 0.14, { gain: 0.3, from: 1500, to: 400, pan: side * 0.5, room: 0.20 });
			tone(t, 240, 0.2, { type: 'square', gain: 0.1, to: 120, cutoff: 1200, pan: side * 0.5, room: 0.18 });
		},
		empty: (t) => [0, 0.09].forEach((late) => tone(t + late, 190, 0.07, { type: 'square', gain: 0.1, cutoff: 1100 })),
		missed: (t) => [0, -2, -5].forEach((note, i) => tone(t + i * 0.09, pitch(12 + note), 0.2, { type: 'square', gain: 0.13, cutoff: 1500, room: 0.16 })),
		moves: (t, { many }) => {
			for (let i = 0; i <= many; i++) bell(t + i * 0.055, 24 + [0, 7, 12, 19][i], 0.13, 0.28, (i % 2 ? 0.3 : -0.3), 0.22);
			hiss(t, 0.2, { gain: 0.16, from: 2400, to: 7000, room: 0.18 });
		},
		close: (t, { side = 0 }) => {
			// Warm mid-focused close-call swoosh (avoids ear-fatiguing 2-5 kHz spike).
			hiss(t, 0.26, { gain: 0.34, from: 2200, to: 520, pan: side * 0.55, room: 0.24 });
			tone(t + 0.025, pitch(28), 0.22, { type: 'triangle', gain: 0.16, cutoff: 2400, pan: side * 0.45, wet: 0.18, room: 0.22 });
			tone(t + 0.070, pitch(35), 0.20, { type: 'sine', gain: 0.12, cutoff: 2600, pan: -side * 0.35, room: 0.22 });
		},
		crash: (t) => {
			duck(t, 0.32, 0.14, 0.60);
			hiss(t, 0.5, { gain: 0.92, from: 2400, to: 220, type: 'lowpass', room: 0.42 });
			tone(t, 200, 0.45, { type: 'sawtooth', gain: 0.48, to: 36, cutoff: 1900, close: 260, room: 0.36 });
			tone(t, 480, 0.24, { type: 'sawtooth', gain: 0.30, to: 160, cutoff: 1800, close: 420, room: 0.28 });
			tone(t, 95, 0.42, { type: 'sine', gain: 0.48, to: 30, room: 0.22 });
			[0, 0.09, 0.16, 0.26].forEach((late, i) => hiss(t + 0.12 + late, 0.055, { gain: 0.24, from: 1300 + i * 280, pan: i % 2 ? 0.55 : -0.55, room: 0.28 }));
			tint.frequency.cancelScheduledValues(t);
			tint.frequency.setValueAtTime(420, t);
			tint.frequency.exponentialRampToValueAtTime(16000, t + 1.1);
		},
		crew: (t) => {
			[12, 19, 24, 31].forEach((n, i) => tone(t + 0.10 + i * 0.067, pitch(n + 2), 0.21, {
				type: 'sine', gain: 0.24, to: pitch(n), pan: (i - 1.5) * 0.27, wet: 0.20, room: 0.32, attack: 0.018,
			}));
		},
		lift: (t) => {
			flying = true;
			duck(t, 0.58, 0.08, 0.32);
			for (const side of [-1, 1]) {
				for (let i = 0; i < 3; i++) hiss(t + i * 0.16, 0.16, { from: 530, to: 3600, swell: true, gain: 0.28 - i * 0.055, pan: side * 0.68, room: 0.36 });
				tone(t, pitch(7), 0.56, { type: 'sine', to: pitch(31), gain: 0.18, attack: 0.065, pan: side * 0.32, detune: 4, room: 0.34 });
			}
			bell(t + 0.23, 36, 0.15, 0.38, 0, 0.38);
		},
		letGo: (t) => {
			flying = false;
			bell(t, 31, 0.21, 0.33, -0.32, 0.32);
			bell(t + 0.095, 24, 0.23, 0.38, 0.32, 0.30);
		},
		dive: (t) => {
			flying = false;
			diving = true;
			duck(t, 0.44, 0.08, 0.22);
			hiss(t, 0.15, { gain: 0.46, from: 5800, to: 650, room: 0.28 });
			tone(t, pitch(39), 0.145, { type: 'sine', gain: 0.29, to: pitch(14), attack: 0.026, wet: 0.08, room: 0.24 });
			tone(t, pitch(31), 0.155, { to: pitch(-5), gain: 0.45, cutoff: 2800, close: 480, attack: 0.018, room: 0.22 });
		},
		strike: (t, { many = 0 }) => {
			diving = false;
			duck(t, 0.36, 0.10, 0.38);
			tone(t, 168, 0.46, { type: 'sine', gain: 0.66, to: 34, attack: 0.003, room: 0.30 });
			tone(t, 440, 0.22, { type: 'sawtooth', gain: 0.34, to: 140, cutoff: 1800, close: 420, attack: 0.003, room: 0.32 });
			hiss(t, 0.24, { gain: 0.56, from: 2800, to: 520, room: 0.38 });
			for (let i = 0; i < Math.min(4, many); i++) bell(t + 0.044 + i * 0.039, [19, 24, 27, 31][i], 0.20, 0.26, i % 2 ? -0.45 : 0.45, 0.30);
		},
		/** Turbo ignition boom + mid-range turbine punch (phone-audible) + flame whoosh + harmonic chord + ducking. */
		turbo: (t) => {
			duck(t, 0.34, 0.14, 0.52);
			tone(t, 118, 0.68, { type: 'sine', gain: 0.62, to: 28, attack: 0.003, room: 0.32 });
			tone(t, 420, 0.38, { type: 'sawtooth', gain: 0.34, to: 180, cutoff: 1900, close: 520, attack: 0.003, room: 0.30 });
			hiss(t, 0.65, { gain: 0.52, from: 480, to: 4200, room: 0.36 });
			hiss(t + 0.03, 0.26, { gain: 0.32, from: 1800, to: 620, room: 0.28 });
			[0, 7, 12, 19, 24].forEach((note, i) => tone(t + i * 0.03, pitch(12 + note), 0.85, {
				type: 'sawtooth', gain: 0.12, cutoff: 4800, close: 760, detune: 10, pan: (i - 2) / 4, wet: 0.32, room: 0.34,
			}));
		},
		/** Mass-weighted layered smash: low-freq thump, mid chassis crunch (phone-clear), metallic clang, debris scatter, and bells. */
		smash: (t, { chain = 1, kind = 'low', side = 0 }) => {
			const heavy = HEAVY_KINDS.has(kind);
			const medium = MEDIUM_KINDS.has(kind);
			const pan = Math.max(-1, Math.min(1, side)) * 0.42;
			const note = 24 + [0, 3, 5, 7, 10, 12, 15, 17, 19][Math.max(0, Math.min(chain, 9) - 1)];

			duck(t, heavy ? 0.36 : medium ? 0.48 : 0.58, heavy ? 0.10 : 0.06, heavy ? 0.34 : 0.26);

			// Layer 1: Mass-weighted sub/low thump.
			tone(t + 0.004, heavy ? 124 : medium ? 156 : 192, heavy ? 0.42 : medium ? 0.30 : 0.22, {
				type: 'sine', gain: heavy ? 0.58 : medium ? 0.50 : 0.42, to: heavy ? 26 : medium ? 38 : 50, attack: 0.002, pan: pan * 0.5, room: heavy ? 0.32 : 0.22,
			});

			// Layer 2: Mid-range chassis crunch & metallic clang partials (keeps heavy hits punchy on phone speakers).
			const partials = heavy ? [390, 620, 960] : medium ? [540, 1040, 1580] : [820, 1420];
			partials.forEach((f, i) => {
				tone(t + 0.005 + i * 0.005, f, heavy ? 0.26 : 0.15, {
					type: heavy ? 'sawtooth' : 'triangle',
					gain: (heavy ? 0.28 : medium ? 0.15 : 0.11) / (1 + i * 0.42),
					to: f * (heavy ? 0.55 : 0.72),
					cutoff: heavy ? 2600 : 3800,
					pan: pan + (i % 2 ? 0.2 : -0.2),
					room: heavy ? 0.38 : 0.28,
				});
			});

			// Layer 3: Impact crack + debris scatter.
			hiss(t, heavy ? 0.17 : 0.11, { gain: heavy ? 0.62 : 0.50, from: heavy ? 2600 : 3600, to: heavy ? 460 : 720, pan, room: heavy ? 0.38 : 0.28 });
			const flecks = heavy ? 3 : medium ? 3 : 2;
			for (let i = 0; i < flecks; i++) {
				hiss(t + 0.045 + i * 0.042, 0.055, {
					gain: (heavy ? 0.20 : 0.14) * (1 - i * 0.2),
					from: (heavy ? 1600 : 2400) + i * 420,
					to: 780,
					pan: (i % 2 ? 1 : -1) * (0.35 + i * 0.14),
					room: 0.26,
				});
			}

			// Musical chain confirmation bells.
			bell(t + 0.036, note, 0.20, 0.24, -0.42, 0.22);
			bell(t + 0.083, note + 7, 0.16, 0.26, 0.42, 0.24);
		},
		/** Physical rigid-body collision sound from cannon-es collide events (road/curb splash-thud or wall clang). */
		bounce: (t, { mass = 3, impact = 6, pan = 0, wall = false }) => {
			if (t - lastBounce < 0.07) return;
			lastBounce = t;
			const calmScale = calmMode ? 0.55 : 1;
			const strength = Math.max(0.06, Math.min(0.32, (impact / 14) * Math.min(1.2, 0.52 + Math.sqrt(mass) * 0.16))) * calmScale;
			const clampedPan = Math.max(-0.92, Math.min(0.92, pan));
			const massFactor = Math.max(0.55, Math.min(1.8, Math.sqrt(mass / 4)));
			if (wall) {
				const base = 440 / massFactor;
				tone(t, base, 0.13, { type: 'triangle', gain: strength * 0.85, to: base * 0.68, cutoff: 3200, attack: 0.002, pan: clampedPan, room: 0.40 });
				tone(t, base * 1.73, 0.09, { type: 'sine', gain: strength * 0.45, to: base * 1.32, attack: 0.002, pan: clampedPan, room: 0.36 });
				hiss(t, 0.075, { gain: strength * 0.9, from: 2800, to: 850, pan: clampedPan, room: 0.34 });
			} else {
				// Wet asphalt / curb landing thud + 450Hz mid slap & water splash (audible on phone micro-speakers).
				const thud = 148 / massFactor;
				tone(t, thud, 0.15, { type: 'sine', gain: strength * 1.0, to: Math.max(36, thud * 0.38), attack: 0.002, pan: clampedPan, room: 0.24 });
				tone(t, 420 / Math.sqrt(massFactor), 0.09, { type: 'triangle', gain: strength * 0.72, to: 185, cutoff: 1500, attack: 0.002, pan: clampedPan, room: 0.22 });
				hiss(t, 0.11, { gain: strength * 0.95, from: 1900, to: 680, pan: clampedPan, room: 0.28 });
			}
		},
		calm: (t) => tone(t, 900, 0.5, { type: 'sawtooth', gain: 0.12, to: 120, cutoff: 3000, close: 300, room: 0.20 }),
		rise: (t) => {
			hiss(t, 1.2, { gain: 0.24, from: 500, to: 8000, swell: true, room: 0.24 });
			tone(t, pitch(0), 1.2, { type: 'sawtooth', gain: 0.1, to: pitch(24), cutoff: 1200, close: 5000, attack: 1.1, detune: 10, room: 0.22 });
		},
		district: (t) => {
			duck(t, 0.58, 0.08, 0.30);
			hiss(t, 1.1, { gain: 0.34, from: 7000, to: 2500, type: 'highpass', room: 0.32 });
			tone(t, 120, 0.6, { type: 'sine', gain: 0.56, to: 34, room: 0.26 });
			[0, 7, 12, 15].forEach((note) => tone(t, pitch(12 + note), 0.7, { type: 'sawtooth', gain: 0.07, cutoff: 4200, close: 500, detune: 8, pan: (note - 8) / 14, wet: 0.24, room: 0.30 }));
		},
		sprint: (t) => {
			duck(t, 0.46, 0.10, 0.30);
			const root = level === 4 ? 0 : 2;
			tone(t, 150, 0.42, { type: 'sine', gain: 0.56, to: 44, room: 0.26 });
			tone(t, 440, 0.24, { type: 'sawtooth', gain: 0.24, to: 220, cutoff: 1800, room: 0.24 });
			hiss(t, 0.62, { gain: 0.28, from: 3800, to: 1400, type: 'highpass', room: 0.30 });
			[0, 7, 12, 19, 24].forEach((note, i) => bell(t + i * 0.1, root + 12 + note, 0.28, i === 4 ? 0.6 : 0.34, (i - 2) * 0.23, 0.30));
		},
		/** Final 10-second chronometer tick: warm dual-tone pulse clearly audible above sprint music without piercing 2-5 kHz. */
		tick: (t) => {
			tone(t, 1320, 0.075, { type: 'triangle', gain: 0.44, cutoff: 3000, attack: 0.002, room: 0.14 });
			tone(t, 660, 0.065, { type: 'sine', gain: 0.34, attack: 0.002, room: 0.10 });
		},
		count: (t) => bell(t, 12, 0.3, 0.3, 0, 0.24),
		go: (t) => {
			bell(t, 24, 0.32, 0.55, 0, 0.30);
			hiss(t, 0.5, { gain: 0.2, from: 1000, to: 6000, room: 0.26 });
		},
		over: (t) => {
			hiss(t, 1.2, { gain: 0.3, from: 6000, to: 1500, type: 'highpass', room: 0.34 });
			[12, 7, 3, 0].forEach((note, i) => bell(t + i * 0.14, 12 + note, 0.28, 0.6, 0, 0.32));
		},
		best: (t) => [0, 3, 7, 12, 15, 19, 24].forEach((note, i) => bell(t + i * 0.08, 12 + note, 0.26, 0.45, (i - 3) * 0.15, 0.30)),
		stamp: (t) => {
			tone(t, 130, 0.20, { type: 'sine', gain: 0.44, to: 44, room: 0.26 });
			tone(t, 520, 0.12, { type: 'triangle', gain: 0.52, to: 220, cutoff: 1900, attack: 0.002, room: 0.22 });
			hiss(t, 0.095, { gain: 0.48, from: 1550, to: 540, room: 0.24 });
		},
	};

	return {
		wake,
		near,
		passBy,
		isMuted: () => muted,
		setCalm(flag) {
			calmMode = Boolean(flag);
		},
		play(name, detail = {}, at = null) {
			if (diving && (name === 'land' || name === 'smash')) return;
			if (ctx && effects[name]) effects[name](at ?? (ctx.currentTime + 0.005), detail);
		},
		/** `now` is the layer 0..4; `pace`, `lean`, `turbo`, and `opts` ({ height, aloft, calm, at }) drive physical beds & reverb space. */
		tickMusic(isRunning, now, pace = 0, lean = 0, turbo = false, opts = {}) {
			if (!ctx || (!externalCtx && ctx.state !== 'running')) return;
			if (opts.calm !== undefined) calmMode = Boolean(opts.calm);
			if (isRunning && !playing) stepIndex = 0;
			if (!isRunning) flying = diving = false;
			playing = isRunning;
			level = Math.max(0, Math.min(4, now));
			key = isRunning ? (level === 4 ? 2 : 0) + (turbo ? 5 : 0) : 0;

			const t = opts.at ?? ctx.currentTime;
			const height = Math.max(0, opts.height ?? 0);
			const aloft = Boolean(opts.aloft ?? flying);
			if (opts.aloft !== undefined) flying = aloft;
			const calmScale = calmMode ? 0.52 : 1;
			const absLean = Math.min(1, Math.abs(lean));
			const p = Math.max(0, Math.min(1, pace));

			// Crossfade narrow wet street reverb <-> airy open-sky reverb when flying.
			streetSend.gain.setTargetAtTime(aloft ? 0.08 : 0.58, t, 0.18);
			skySend.gain.setTargetAtTime(aloft ? 0.86 : 0.02, t, 0.18);

			// Layer 1: Airy street/sky wind.
			wind.loud.gain.setTargetAtTime(isRunning ? (0.009 + p * 0.020 + absLean * 0.018 + (aloft ? 0.014 : 0)) * calmScale : 0, t, 0.06);
			wind.band.frequency.setTargetAtTime(420 + p * 880 + absLean * 640 + (aloft ? 480 : 0), t, 0.06);

			// Layer 2: Hoverboard motor hum (tracks speed, carving load, and air height).
			const hoverFreq = 86 + p * 76 + absLean * 26 + Math.min(4, height) * 14 + (turbo ? 24 : 0);
			hover.osc.frequency.setTargetAtTime(hoverFreq, t, 0.05);
			hover.sub.frequency.setTargetAtTime(hoverFreq * 0.5, t, 0.05);
			hover.filter.frequency.setTargetAtTime(280 + p * 440 + absLean * 190 + (turbo ? 260 : 0), t, 0.06);
			hover.gain.gain.setTargetAtTime(isRunning ? (0.014 + p * 0.012 + absLean * 0.008) * calmScale : 0, t, 0.06);

			// Layer 3: Wet-road spray (fades cleanly to 0 when jumping or aloft).
			const onRoad = aloft ? 0 : Math.max(0, 1 - height / 0.35);
			spray.band.frequency.setTargetAtTime(1400 + p * 1950 + absLean * 980, t, 0.05);
			spray.gain.gain.setTargetAtTime(isRunning ? (0.009 + p * 0.024 + absLean * 0.028) * onRoad * calmScale : 0, t, 0.045);

			// Layer 4: Continuous turbo flame roar (balanced mid/low for phone speakers while leaving cue headroom).
			flame.low.frequency.setTargetAtTime(240 + p * 110 + absLean * 60, t, 0.06);
			flame.mid.frequency.setTargetAtTime(760 + p * 360 + absLean * 200, t, 0.06);
			flame.osc.frequency.setTargetAtTime(52 + p * 16, t, 0.06);
			flame.gain.gain.setTargetAtTime(isRunning && turbo ? 0.12 * calmScale : 0, t, turbo ? 0.045 : 0.14);

			if (opts.bedsOnly) return;
			const sixteenth = 60 / (isRunning ? TEMPO[level] : 92) / 4;
			if (nextStep < t) nextStep = t + (externalCtx ? 0 : 0.05);
			while (nextStep < t + LOOKAHEAD) {
				playStep(nextStep, sixteenth);
				nextStep += sixteenth;
				stepIndex += 1;
			}
		},
		toggleMute() {
			muted = !muted;
			if (out) out.gain.value = muted ? 0 : 1;
			if (!externalCtx) keep('muted', muted ? '1' : '');
			return muted;
		},
		setMuted(flag) {
			muted = Boolean(flag);
			if (out) out.gain.value = muted ? 0 : 1;
			if (!externalCtx) keep('muted', muted ? '1' : '');
			return muted;
		},
		rest() {
			if (!externalCtx && ctx?.state === 'running') ctx.suspend();
		},
	};
}
