// Tiny Web Audio synth: every sound effect is generated, so there are no audio files to load.
import { getApp } from "./store";

let ctx: AudioContext | null = null;
let master: GainNode | null = null;

function audio(): AudioContext | null {
  if (getApp().muted) return null;
  try {
    if (!ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.45;
      master.connect(ctx.destination);
    }
    if (ctx.state === "suspended") void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

// Browsers only allow audio after a user gesture; unlock on the first one.
for (const ev of ["pointerdown", "keydown"]) {
  window.addEventListener(ev, () => audio(), { once: true, capture: true });
}

interface ToneOpts {
  type?: OscillatorType;
  gain?: number;
  slideTo?: number;
  attack?: number;
}

function tone(freq: number, start: number, dur: number, o: ToneOpts = {}) {
  const a = audio();
  if (!a || !master) return;
  const t = a.currentTime + start;
  const osc = a.createOscillator();
  const g = a.createGain();
  osc.type = o.type ?? "sine";
  osc.frequency.setValueAtTime(freq, t);
  if (o.slideTo) osc.frequency.exponentialRampToValueAtTime(o.slideTo, t + dur);
  const peak = o.gain ?? 0.3;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + (o.attack ?? 0.012));
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g).connect(master);
  osc.start(t);
  osc.stop(t + dur + 0.05);
}

function noise(start: number, dur: number, gain = 0.25, filterFreq = 1800) {
  const a = audio();
  if (!a || !master) return;
  const t = a.currentTime + start;
  const len = Math.max(1, Math.floor(a.sampleRate * dur));
  const buf = a.createBuffer(1, len, a.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = a.createBufferSource();
  src.buffer = buf;
  const f = a.createBiquadFilter();
  f.type = "bandpass";
  f.frequency.value = filterFreq;
  const g = a.createGain();
  g.gain.value = gain;
  src.connect(f).connect(g).connect(master);
  src.start(t);
}

export const sfx = {
  click: () => tone(660, 0, 0.07, { type: "triangle", gain: 0.18 }),
  pop: () => tone(420, 0, 0.12, { type: "sine", gain: 0.35, slideTo: 900 }),
  blip: () => tone(1250, 0, 0.06, { type: "sine", gain: 0.08 }),
  join: () => {
    tone(520, 0, 0.1, { type: "triangle", gain: 0.2 });
    tone(780, 0.08, 0.14, { type: "triangle", gain: 0.2 });
  },
  /** Someone else's turn starts. */
  turnStart: () => {
    tone(740, 0, 0.16, { type: "sine", gain: 0.22 });
    tone(988, 0.1, 0.22, { type: "sine", gain: 0.18 });
  },
  /** Your turn: bright and unmissable. */
  myTurn: () => {
    [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.075, 0.22, { type: "triangle", gain: 0.28 }));
    tone(1568, 0.32, 0.35, { type: "sine", gain: 0.12 });
  },
  turnEnd: () => {
    tone(600, 0, 0.1, { type: "square", gain: 0.06, slideTo: 300 });
    noise(0, 0.08, 0.12, 2500);
  },
  tick: () => tone(1400, 0, 0.04, { type: "square", gain: 0.06 }),
  reveal: () => {
    noise(0, 0.35, 0.18, 900);
    [392, 523, 659].forEach((f, i) => tone(f, 0.15 + i * 0.09, 0.35, { type: "triangle", gain: 0.22 }));
  },
  bell: () => {
    tone(880, 0, 0.9, { type: "sine", gain: 0.25 });
    tone(1320, 0, 0.6, { type: "sine", gain: 0.1 });
  },
  vote: () => {
    noise(0, 0.12, 0.35, 200);
    tone(110, 0, 0.18, { type: "sine", gain: 0.4, slideTo: 60 });
  },
  select: () => tone(880, 0, 0.08, { type: "triangle", gain: 0.2, slideTo: 1200 }),
  drumroll: () => {
    for (let i = 0; i < 22; i++) noise(i * 0.06, 0.06, 0.12 + i * 0.008, 350);
    noise(1.35, 0.4, 0.5, 220);
    tone(98, 1.35, 0.5, { type: "sine", gain: 0.5, slideTo: 55 });
  },
  win: () => {
    [523, 659, 784, 1047, 784, 1047].forEach((f, i) =>
      tone(f, i * 0.11, i === 5 ? 0.6 : 0.16, { type: "triangle", gain: 0.25 }),
    );
  },
  lose: () => {
    [392, 370, 349, 330].forEach((f, i) => tone(f, i * 0.2, 0.3, { type: "sawtooth", gain: 0.08 }));
  },
  error: () => tone(200, 0, 0.18, { type: "square", gain: 0.08, slideTo: 140 }),
};

export function vibrate(pattern: number | number[]) {
  try {
    if (!getApp().muted) navigator.vibrate?.(pattern);
  } catch {
    /* unsupported */
  }
}
