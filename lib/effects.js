// Sound effects, each built from the synthesiser with small random changes per take.
import { SR, rng, biquad, reverb, finish, wrapLoop, mtof } from "./dsp.js";
import { instruments as I, drums as D, struck, held, noise, decay, buf } from "./instruments.js";
const TAU = Math.PI * 2;

/** A tone that glides: f(t), a(t) with t from 0 to 1. */
const glide = (sec, f, a, shape = Math.sin) => { const y = buf(sec); let p = 0; for (let i = 0; i < y.length; i++) { const t = i / y.length; p += f(t) / SR; y[i] = shape(TAU * p) * a(t); } return y; };
const arch = (t) => Math.sin(Math.PI * t);
const soft = (x) => Math.tanh(1.8 * Math.sin(x));
/** Noise whose tone moves, made in short overlapping slices. */
function sweep(sec, r, f, a, q = 1.2) {
  const y = buf(sec), n = noise(sec, r), hop = 1024;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let s = 0; s < y.length; s += hop) {
    const w = TAU * Math.min(16000, f(s / y.length)) / SR, al = Math.sin(w) / (2 * q), a0 = 1 + al, b = al / a0, c1 = -2 * Math.cos(w) / a0, c2 = (1 - al) / a0;
    for (let i = s; i < Math.min(y.length, s + hop); i++) { const o = b * n[i] - b * x2 - c1 * y1 - c2 * y2; x2 = x1; x1 = n[i]; y2 = y1; y1 = o; y[i] = o * a(i / y.length) * 2; }
  }
  return y;
}
class Mix {
  constructor(sec, r) { this.sec = sec; this.r = r; this.L = buf(sec); this.R = buf(sec); this.room = 0.15; }
  add(y, t = 0, v = 1, pan = 0) { const o = Math.round(t * SR), a = (pan + 1) * Math.PI / 4, l = v * Math.cos(a), r = v * Math.sin(a); for (let i = 0; i < y.length; i++) { const j = i + o; if (j >= 0 && j < this.L.length) { this.L[j] += y[i] * l; this.R[j] += y[i] * r; } } return this; }
}
const tune = (m, inst, notes, step, v = 0.7, dur = 0.3) => notes.forEach((n, i) => n != null && m.add(I[inst](mtof(n), dur, v, m.r), i * step, 1, (i % 3 - 1) * 0.15));
/** Scatter short sounds over the whole length, for textures such as rain or birds. */
const scatter = (m, every, make, v = 1) => { for (let t = m.r.range(0, every); t < m.sec; t += every * m.r.range(0.4, 1.6)) m.add(make(), t, v * m.r.range(0.5, 1), m.r.range(-0.8, 0.8)); };

// id: [name, words, default seconds, can loop, make(mix, r)]
const E = {
  correct: ["Correct answer", "correct right yes success ding well done good", 1.2, 0, (m, r) => { const k = r.int(-2, 3); tune(m, "bells", [72 + k, 76 + k, 79 + k], 0.09, 0.8, 0.6); }],
  "try-again": ["Try again (gentle)", "wrong incorrect try again oops no mistake miss", 1, 0, (m, r) => { const k = r.int(-2, 2); tune(m, "marimba", [64 + k, 60 + k], 0.16, 0.8); }],
  tada: ["Ta-da!", "tada fanfare winner win victory celebrate trumpet", 2, 0, (m, r) => { const k = r.int(-2, 3); for (const n of [60, 64, 67]) m.add(I.brass(mtof(n + k), 0.12, 0.8, r), 0); for (const n of [60, 64, 67, 72]) m.add(I.brass(mtof(n + k), 0.9, 0.9, r), 0.2); m.room = 0.35; }],
  sparkle: ["Magic sparkle", "sparkle magic magical fairy twinkle star glitter shimmer wand spell", 1.8, 0, (m, r) => { for (let i = 0; i < 16; i++) m.add(I["music box"](mtof(79 + [0, 2, 4, 7, 9][i % 5] + 12 * Math.floor(i / 5)), 0.2, 0.5), i * 0.055 + r.range(0, 0.02), 1, r.range(-0.7, 0.7)); m.room = 0.5; }],
  "level-up": ["Level up", "level up upgrade unlock achievement badge reward", 1.6, 0, (m, r) => { const k = r.int(-2, 3); tune(m, "xylophone", [60, 64, 67, 72, 76, 79, 84].map((n) => n + k), 0.075, 0.8, 0.4); }],
  grow: ["Leaf grows", "grow growing leaf plant sprout tree bloom", 1.5, 0, (m, r) => { m.add(glide(0.9, (t) => 220 + 520 * t * t, (t) => 0.35 * arch(t)), 0); tune(m, "thumb piano", [67, 71, 74, 79].map((n) => n + r.int(0, 1)), 0.16, 0.6); m.room = 0.35; }],
  pop: ["Pop", "pop bubble bubbles pops", 0.35, 0, (m, r) => m.add(glide(0.09, (t) => r.range(380, 420) + 900 * t, (t) => (1 - t) * Math.min(1, t * 30)), 0.01)],
  tap: ["Button tap", "tap click button press select", 0.25, 0, (m, r) => m.add(struck(r.range(620, 760), 0.1, 0.8, [[1, 1, 0.02], [2.7, 0.3, 0.008]]), 0.005)],
  whoosh: ["Whoosh", "whoosh swoosh swish fly flying slide transition", 0.8, 0, (m, r) => { const c = r.range(700, 1100); m.add(sweep(m.sec * 0.95, r, (t) => c + 2600 * arch(t), (t) => arch(t) ** 2), 0); }],
  boing: ["Boing", "boing bounce spring jump jumping hop", 0.9, 0, (m, r) => { const f = r.range(130, 180); m.add(glide(0.85, (t) => f * (1 + 0.9 * t) * (1 + 0.16 * Math.sin(TAU * 13 * t * (1 - 0.3 * t))), (t) => (1 - t) ** 1.6 * Math.min(1, t * 60), soft), 0); }],
  slide: ["Slide whistle", "slide whistle down up wheee", 1, 0, (m, r) => { const up = r.chance(0.5); m.add(glide(0.9, (t) => 500 + 900 * (up ? t : 1 - t) + 14 * Math.sin(TAU * 6 * t), (t) => 0.7 * Math.min(1, t * 12, (1 - t) * 12)), 0); }],
  "page-turn": ["Page turn", "page book turn paper flip", 0.7, 0, (m, r) => { m.add(sweep(0.4, r, (t) => 2400 + 2600 * t, (t) => arch(t) ** 1.5 * (0.6 + 0.4 * Math.abs(Math.sin(40 * t))), 0.8), 0.02); m.add(decay(biquad(noise(0.12, r), "bp", 1500, 0.8), 0.02, 0.9), 0.4); }],
  drop: ["Water drop", "drop drip water plop", 0.7, 0, (m, r) => { const f = r.range(520, 760); m.add(glide(0.13, (t) => f + 900 * t * t, (t) => (1 - t) ** 1.5 * Math.min(1, t * 20)), 0.01); m.room = 0.55; }],
  splash: ["Splash", "splash puddle swim dive", 1.4, 0, (m, r) => { m.add(sweep(1.1, r, (t) => 2600 - 1700 * t, (t) => Math.exp(-5 * t) * Math.min(1, t * 60), 0.6), 0); for (let i = 0; i < 9; i++) { const f = r.range(450, 1100); m.add(glide(0.07, (t) => f * (1 + t), (t) => 0.3 * arch(t)), 0.12 + i * r.range(0.04, 0.09)); } }],
  rain: ["Rain", "rain raining rainy shower drizzle", 10, 1, (m, r) => { m.add(biquad(biquad(noise(m.sec, r), "hp", 900), "lp", 7000), 0, 0.12, -0.6); m.add(biquad(biquad(noise(m.sec, r), "hp", 700), "lp", 6000), 0, 0.12, 0.6); scatter(m, 0.03, () => { const f = r.range(1400, 4200); return glide(0.02, () => f, (t) => 0.25 * (1 - t)); }); }],
  wind: ["Wind", "wind windy breeze blowing harmattan", 10, 1, (m, r) => { const w = [1, 2, 3].map(() => r.next() * TAU); for (const p of [-0.5, 0.5]) m.add(sweep(m.sec, r, (t) => 420 + 170 * Math.sin(TAU * t + w[0] + p) + 110 * Math.sin(TAU * 3 * t + w[1]), (t) => 0.6 + 0.3 * Math.sin(TAU * 2 * t + w[2] + p), 1.6), 0, 1, p); }],
  waves: ["Ocean waves", "ocean sea wave waves beach shore", 12, 1, (m, r) => { for (const p of [-0.5, 0.5]) m.add(sweep(m.sec, r, (t) => 500 + 900 * (0.5 - 0.5 * Math.cos(TAU * 2 * t + p * 0.6)) ** 2, (t) => 0.2 + 0.8 * (0.5 - 0.5 * Math.cos(TAU * 2 * t + p * 0.6)) ** 2, 0.5), 0, 1, p); }],
  thunder: ["Distant thunder (soft)", "thunder storm lightning rumble", 4, 0, (m, r) => { m.add(biquad(biquad(noise(4, r), "lp", 130), "lp", 200).map((v, i) => { const t = i / SR; return v * 6 * Math.min(1, t * 3) * Math.exp(-t) * (0.7 + 0.3 * Math.sin(9 * t + 2 * Math.sin(5 * t))); }), 0); m.room = 0.4; }],
  fire: ["Campfire", "fire campfire crackle crackling bonfire", 8, 1, (m, r) => { m.add(biquad(noise(m.sec, r), "lp", 350), 0, 0.35); scatter(m, 0.09, () => decay(biquad(noise(0.04, r), "bp", r.range(1200, 4500), 1.5), r.range(0.002, 0.008), r.range(0.3, 1.4))); }],
  stream: ["Stream", "stream river brook creek flowing", 10, 1, (m, r) => { m.add(biquad(noise(m.sec, r), "bp", 900, 0.5), 0, 0.12); scatter(m, 0.035, () => { const f = r.range(350, 1300); return glide(r.range(0.04, 0.1), (t) => f * (1 + 0.5 * t), (t) => 0.22 * arch(t)); }); }],
  birds: ["Birdsong", "bird birds birdsong chirp chirping tweet morning", 8, 1, (m, r) => { const call = () => { const f = r.range(2200, 3800), n = r.int(2, 5), y = buf(n * 0.13 + 0.05); for (let k = 0; k < n; k++) { const g = glide(0.09, (t) => f * (1 + 0.25 * Math.sin(Math.PI * t * r.range(0.9, 1.1)) - 0.05 * k), (t) => 0.5 * arch(t)); g.forEach((v, i) => { y[i + Math.round(k * 0.13 * SR)] += v; }); } return y; }; scatter(m, 0.9, call); m.room = 0.4; }],
  crickets: ["Crickets at night", "cricket crickets night evening insects", 8, 1, (m, r) => { for (const [f, p] of [[4300, -0.6], [4650, 0.6]]) for (let t = r.range(0, 0.4); t < m.sec; t += 0.72) for (let k = 0; k < 3; k++) m.add(glide(0.045, () => f, (x) => 0.3 * arch(x)), t + k * 0.065, 1, p); }],
  frog: ["Frog", "frog frogs ribbit croak toad", 0.9, 0, (m, r) => { const f = r.range(150, 190); for (const [t, k] of [[0, 1], [0.28, 1.3]]) m.add(biquad(glide(0.22, (x) => f * k * (1 + 0.25 * x), (x) => arch(x) * (0.55 + 0.45 * Math.sin(TAU * 9 * x)), soft), "bp", 750, 0.9), t, 1.5); }],
  bee: ["Buzzing bee", "bee bees buzz buzzing fly insect", 2.5, 0, (m, r) => { const f = r.range(185, 230); m.add(biquad(glide(2.4, (t) => f * (1 + 0.1 * Math.sin(TAU * 2 * t) + 0.02 * Math.sin(TAU * 17 * t)), (t) => arch(t), (x) => { const p = (x / TAU) % 1; return 2 * p - 1; }), "lp", 2200), 0, 0.6); }],
  owl: ["Owl", "owl hoot", 1.8, 0, (m, r) => { const f = r.range(350, 410); for (const [t, d] of [[0, 0.22], [0.42, 0.16], [0.68, 0.7]]) m.add(held(f, d, 0.7, [1, 0.12], { attack: 0.05, release: 0.05, vib: 0.006, breath: 0.12, r }), t); m.room = 0.55; }],
  duck: ["Duck", "duck quack ducks", 0.9, 0, (m, r) => { for (const t of [0, 0.32]) { const f = r.range(230, 270), s = glide(0.2, (x) => f * (1.15 - 0.3 * x), (x) => Math.min(1, x * 25) * (1 - x), (x) => Math.tanh(4 * Math.sin(x))); m.add(biquad(s, "bp", 1150, 2.2), t, 1.8); } }],
  hooves: ["Clip-clop", "horse hoof hooves clip clop donkey gallop", 2.4, 1, (m, r) => { for (let i = 0; i * 0.3 < m.sec - 0.05; i++) m.add(struck(i % 2 ? 640 : 820, 0.1, 0.8, [[1, 1, 0.022], [2.3, 0.4, 0.01]]), i * 0.3 + r.range(0, 0.01), 1, i % 2 ? 0.2 : -0.2); }],
  footsteps: ["Footsteps", "footsteps footstep walk walking steps", 2.4, 1, (m, r) => { for (let i = 0; i * 0.5 < m.sec - 0.1; i++) { m.add(decay(biquad(noise(0.15, r), "bp", r.range(380, 480), 0.9), 0.03, 1.4), i * 0.5, 1, i % 2 ? 0.2 : -0.2); m.add(D.kick(0.25), i * 0.5); } }],
  knock: ["Door knock", "knock knocking door", 1, 0, (m, r) => { const f = r.range(170, 210); for (const t of [0, 0.2, 0.4]) m.add(struck(f, 0.1, 0.9, [[1, 1, 0.03], [2.4, 0.6, 0.015], [4.1, 0.3, 0.008]]), t); }],
  "school-bell": ["School bell", "school bell ring ringing", 2.5, 0, (m, r) => { for (let i = 0; i < 26; i++) m.add(struck(1250, 0.1, 0.4, [[1, 1, 0.12], [1.5, 0.6, 0.1], [2.7, 0.35, 0.05]]), i * 0.065 + r.range(0, 0.004)); }],
  clock: ["Ticking clock", "clock tick ticking tock timer countdown", 4, 1, (m) => { for (let i = 0; i < Math.round(m.sec * 2); i++) m.add(struck(i % 2 ? 1500 : 1900, 0.05, 0.7, [[1, 1, 0.01], [2.2, 0.5, 0.005]]), i * 0.5); }],
  train: ["Train", "train steam choo chug locomotive railway", 4, 1, (m, r) => { for (let i = 0; i * 0.25 < m.sec - 0.05; i++) m.add(decay(biquad(noise(0.22, r), "bp", 900, 0.7), i % 4 ? 0.045 : 0.075, i % 4 ? 0.6 : 1.1, 0.01), i * 0.25); }],
  horn: ["Friendly car horn", "car horn beep toot honk vehicle bus", 0.9, 0, (m, r) => { for (const [t, d] of [[0, 0.12], [0.22, 0.35]]) for (const f of [392, 494]) m.add(held(f, d, 0.5, [1, 0.6, 0.4, 0.25], { attack: 0.01, release: 0.03, r }), t); }],
  rocket: ["Rocket launch", "rocket launch blast space spaceship takeoff", 4, 0, (m, r) => { m.add(sweep(4, r, (t) => 160 + 700 * t * t, (t) => Math.min(1, t * 5) * (1 - t) ** 0.6, 0.5), 0, 1.3); m.add(biquad(noise(4, r), "lp", 160).map((v, i) => v * 2.2 * Math.min(1, i / SR) * Math.max(0, 1 - i / (4 * SR))), 0); }],
  robot: ["Robot beeps", "robot computer beep beeps bleep machine", 1.1, 0, (m, r) => { for (let i = 0; i < 6; i++) { const f = r.pick([523, 659, 784, 988, 1175]); m.add(glide(0.1, () => f, (t) => 0.5 * Math.min(1, t * 15, (1 - t) * 15), soft), i * 0.15); } }],
  applause: ["Applause", "applause clapping clap audience crowd cheer", 3, 0, (m, r) => { for (let i = 0; i < 260; i++) { const t = r.range(0, 2.7); m.add(decay(biquad(noise(0.05, r), "bp", r.range(900, 2100), 1.3), 0.012, 0.6 * Math.min(1, t * 3, (3 - t) * 0.9)), t, 1, r.range(-0.9, 0.9)); } m.room = 0.25; }],
  drumroll: ["Drum roll", "drumroll drum roll suspense", 2.4, 0, (m, r) => { for (let i = 0; i < 50; i++) m.add(decay(biquad(noise(0.08, r), "bp", 1800, 0.6), 0.02, 0.25 + 0.6 * i / 50), i * 0.036); m.add(D.kick(1), 1.85); m.add(decay(biquad(noise(0.5, r), "hp", 5000), 0.14, 0.7), 1.85); }],
  heartbeat: ["Heartbeat", "heart heartbeat pulse beat", 4, 1, (m) => { for (let i = 0; i < Math.round(m.sec); i++) { m.add(D.kick(0.9), i); m.add(D.kick(0.6), i + 0.24); } }],
};

export const EFFECTS = Object.entries(E).map(([id, [name, , seconds, loops]]) => ({ id, name, seconds, loops: !!loops }));
const clean = (s) => String(s ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter(Boolean);

/** Best matching effects for a description, best first. Empty when nothing fits. */
export function findEffects(text) {
  const ws = new Set(clean(text));
  return Object.entries(E).map(([id, [name, words]]) => { const title = clean(name); let s = 0; for (const w of new Set([...clean(words), ...title])) if (ws.has(w)) s += title.includes(w) ? 1.5 : 1; return { id, name, score: s }; }).filter((x) => x.score > 0).sort((a, b) => b.score - a.score);
}

const STEADY = ["rain", "wind", "waves", "fire", "stream"];
export function renderEffect({ effect, seconds, seed, loop = false }) {
  const def = E[effect]; if (!def) throw new Error("Unknown effect");
  const r = rng(seed), canLoop = !!def[3], cross = loop && canLoop && STEADY.includes(effect), sec = (canLoop ? Math.max(1, Math.min(30, seconds || def[2])) : def[2]) + (cross ? 0.5 : 0), tail = 0.6;
  const len = Math.round(sec * SR), m = new Mix(sec, r); def[4](m, r);
  let L = new Float32Array(len + Math.round((canLoop && !loop ? 0 : tail) * SR)), R = new Float32Array(L.length); L.set(m.L.subarray(0, len)); R.set(m.R.subarray(0, len));
  if (m.room) { const [a, b] = reverb(L, R, { size: 0.7 }); for (let i = 0; i < L.length; i++) { L[i] += a[i] * m.room; R[i] += b[i] * m.room; } }
  if (loop && canLoop) {
    L = wrapLoop(L, len); R = wrapLoop(R, len);
    if (cross) { // steady textures: blend the last half second into the start
      const n = Math.round(0.5 * SR), out = (x) => { const y = x.slice(0, len - n); for (let i = 0; i < n; i++) { const g = i / n; y[i] = x[i] * Math.sqrt(g) + x[len - n + i] * Math.sqrt(1 - g); } return y; };
      L = out(L); R = out(R);
    }
  }
  const quiet = ["rain", "wind", "waves", "fire", "stream", "crickets", "birds"].includes(effect);
  return { ...finish(L, R, { target: quiet ? -24 : -18, ceilingDb: -4, loop: loop && canLoop, fadeIn: quiet && !loop ? 0.4 : 0.003, fadeOut: quiet && !loop ? 0.8 : 0.08 }), seconds: L.length / SR, timings: [], settings: { effect, name: def[0] } };
}
export const effectName = (id) => E[id]?.[0];
