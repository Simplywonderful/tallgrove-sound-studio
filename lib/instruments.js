// Every instrument is synthesised here. No samples are used, so there is nothing to license.
import { SR, biquad } from "./dsp.js";
const TAU = Math.PI * 2;
const buf = (sec) => new Float32Array(Math.max(1, Math.ceil(sec * SR)));

/** Struck or plucked sounds: a set of partials, each fading at its own speed. */
function struck(f, dur, v, partials, { attack = 0.002, release = 0.12, hold = Infinity } = {}) {
  const longest = Math.max(...partials.map((p) => p[2])), sec = Math.min(longest * 5, Math.min(hold, dur) + (hold === Infinity ? longest * 5 : release * 4)), y = buf(sec);
  for (const [ratio, amp, tau] of partials) {
    const fr = f * ratio; if (fr > 15000) continue;
    const w = TAU * fr / SR, k = Math.exp(-1 / (tau * SR)); let e = amp * v;
    const c = 2 * Math.cos(w); let s1 = -Math.sin(w), s2 = -Math.sin(2 * w);
    for (let i = 0; i < y.length; i++) { const s = c * s1 - s2; s2 = s1; s1 = s; y[i] += s * e; e *= k; }
  }
  const a = attack * SR; for (let i = 0; i < a && i < y.length; i++) y[i] *= i / a;
  if (hold !== Infinity) { const from = Math.floor(dur * SR), k = Math.exp(-1 / (release * SR)); let g = 1; for (let i = from; i < y.length; i++) { g *= k; y[i] *= g; } }
  const z = Math.min(y.length, 400); for (let i = 0; i < z; i++) y[y.length - 1 - i] *= i / z;
  return y;
}

/** Held sounds: harmonics with a swell, a release and gentle vibrato. */
function held(f, dur, v, harm, { attack = 0.05, release = 0.15, vib = 0.003, vibRate = 5, detune = 0, breath = 0, r } = {}) {
  const y = buf(dur + release * 3), voices = detune ? [-detune, detune] : [0], top = harm.filter((_, i) => f * (i + 1) < 12000);
  // One cycle is worked out once and then read back at the right speed.
  const N = 2048, table = new Float32Array(N + 1);
  for (let i = 0; i <= N; i++) for (let h = 0; h < top.length; h++) table[i] += top[h] * Math.sin(TAU * i * (h + 1) / N);
  for (const d of voices) {
    let ph = r ? r.next() : 0, lfo = 0;
    for (let i = 0; i < y.length; i++) {
      if (i % 32 === 0) { const t = i / SR; lfo = vib * Math.min(1, t / 0.4) * Math.sin(TAU * vibRate * t); }
      ph += f * (1 + d + lfo) / SR; ph -= Math.floor(ph);
      const q = ph * N, k = q | 0; y[i] += (table[k] + (table[k + 1] - table[k]) * (q - k)) / voices.length;
    }
  }
  if (breath && r) { const n = buf(dur + release * 3); for (let i = 0; i < n.length; i++) n[i] = r.next() * 2 - 1; const b = biquad(n, "bp", Math.min(f * 2, 6000), 2); for (let i = 0; i < y.length; i++) y[i] += b[i] * breath; }
  const off = dur * SR;
  for (let i = 0; i < y.length; i++) { const e = Math.min(1, i / (attack * SR)); y[i] *= v * e * e * (3 - 2 * e) * (i > off ? Math.exp(-(i - off) / (release * SR)) : 1); }
  const z = Math.min(y.length, 600); for (let i = 0; i < z; i++) y[y.length - 1 - i] *= i / z;
  return y;
}

function pluck(f, dur, v, r, { bright = 0.5, sustain = 0.996 } = {}) {
  const y = buf(Math.min(2.4, dur + 0.9)), n = SR / f, N = Math.floor(n), frac = n - N, d = new Float32Array(N + 1);
  let lp = 0; for (let i = 0; i <= N; i++) { lp += (r.next() * 2 - 1 - lp) * bright; d[i] = lp; }
  let p = 0, prev = 0;
  for (let i = 0; i < y.length; i++) { const a = d[p], b = d[(p + 1) % (N + 1)], cur = a + (b - a) * (1 - frac); d[p] = (cur + prev) * 0.5 * sustain; prev = cur; y[i] = cur; p = (p + 1) % (N + 1); }
  const off = dur * SR; for (let i = 0; i < y.length; i++) y[i] *= v * 1.6 * (i > off ? Math.exp(-(i - off) / (0.12 * SR)) : 1) * Math.min(1, i / 40);
  return y;
}

export const instruments = {
  "music box": (f, d, v) => struck(f * 2, d, v * 0.5, [[1, 1, 0.55], [2, 0.35, 0.3], [3.01, 0.18, 0.18], [5.4, 0.1, 0.06]]),
  xylophone: (f, d, v) => struck(f * 2, d, v * 0.7, [[1, 1, 0.16], [3.93, 0.35, 0.06], [9.3, 0.12, 0.02]]),
  marimba: (f, d, v) => struck(f, d, v * 0.85, [[1, 1, 0.3], [3.95, 0.25, 0.07], [9.2, 0.08, 0.025]]),
  "thumb piano": (f, d, v) => struck(f, d, v * 0.75, [[1, 1, 0.45], [2.02, 0.12, 0.2], [5.42, 0.22, 0.06], [8.9, 0.08, 0.03]]),
  bells: (f, d, v) => struck(f * 2, d, v * 0.35, [[0.5, 0.35, 0.9], [1, 1, 0.8], [2.4, 0.4, 0.4], [3, 0.2, 0.3], [4.5, 0.12, 0.15]]),
  piano: (f, d, v) => struck(f, d, v * 0.5, [1, 2, 3, 4, 5, 6, 7].map((h) => [h * Math.sqrt(1 + 0.0004 * h * h), 1 / h ** 1.35, 1.1 / (1 + h * 0.45)]), { attack: 0.004, hold: 6, release: 0.14 }),
  ukulele: (f, d, v, r) => pluck(f, d, v * 0.8, r, { bright: 0.42, sustain: 0.994 }),
  guitar: (f, d, v, r) => pluck(f, d, v * 0.8, r, { bright: 0.3, sustain: 0.997 }),
  flute: (f, d, v, r) => held(f, d, v * 0.42, [1, 0.28, 0.09, 0.03], { attack: 0.05, release: 0.08, vib: 0.004, breath: 0.1, r }),
  whistle: (f, d, v, r) => held(f * 2, d, v * 0.3, [1, 0.05], { attack: 0.03, release: 0.05, vib: 0.007, vibRate: 5.6, breath: 0.05, r }),
  clarinet: (f, d, v, r) => held(f, d, v * 0.32, [1, 0.05, 0.4, 0.04, 0.18, 0.02, 0.08], { attack: 0.03, release: 0.06, vib: 0.002, r }),
  strings: (f, d, v, r) => held(f, d, v * 0.22, [1, 0.5, 0.32, 0.2, 0.12, 0.07], { attack: 0.18, release: 0.22, vib: 0.003, detune: 0.0025, r }),
  pad: (f, d, v, r) => held(f, d, v * 0.24, [1, 0.35, 0.12, 0.05], { attack: 0.4, release: 0.4, vib: 0.001, detune: 0.004, r }),
  brass: (f, d, v, r) => held(f, d, v * 0.24, [1, 0.75, 0.55, 0.35, 0.2, 0.1], { attack: 0.035, release: 0.07, vib: 0.002, r }),
  bass: (f, d, v) => struck(f, d, v * 0.95, [[1, 1, 0.6], [2, 0.42, 0.35], [3, 0.16, 0.15], [4, 0.06, 0.08]], { attack: 0.006, hold: 6, release: 0.06 }),
};
export const melodic = Object.keys(instruments).filter((n) => n !== "bass" && n !== "pad");

const noise = (sec, r) => { const y = buf(sec); for (let i = 0; i < y.length; i++) y[i] = r.next() * 2 - 1; return y; };
const decay = (y, tau, v, attack = 0.001) => { for (let i = 0; i < y.length; i++) y[i] *= v * Math.exp(-i / (tau * SR)) * Math.min(1, i / (attack * SR)); return y; };
function drum(f0, f1, bend, tau, v) { const y = buf(tau * 6); let ph = 0; for (let i = 0; i < y.length; i++) { ph += (f1 + (f0 - f1) * Math.exp(-i / (bend * SR))) / SR; y[i] = Math.sin(TAU * ph) * v * Math.exp(-i / (tau * SR)) * Math.min(1, i / 60); } return y; }
export const drums = {
  kick: (v) => drum(120, 52, 0.03, 0.11, v * 0.9),
  shaker: (v, r) => decay(biquad(noise(0.12, r), "bp", 7000, 0.9), 0.022, v * 0.55, 0.008),
  clap: (v, r) => { const y = buf(0.25); for (const t of [0, 0.011, 0.021]) { const b = decay(biquad(noise(0.2, r), "bp", 1500, 1), t ? 0.035 : 0.01, v * 0.9); const o = Math.floor(t * SR); for (let i = 0; i < b.length && i + o < y.length; i++) y[i + o] += b[i]; } return y; },
  block: (v) => struck(880, 0.1, v * 0.5, [[1, 1, 0.025], [2.6, 0.4, 0.012]]),
  conga: (v, r, hi = false) => drum(hi ? 330 : 215, hi ? 290 : 185, 0.02, 0.09, v * 0.6),
  talking: (v, r, up = false) => drum(up ? 150 : 260, up ? 250 : 140, 0.09, 0.14, v * 0.6),
  bell: (v) => struck(1050, 0.2, v * 0.28, [[1, 1, 0.07], [1.51, 0.7, 0.05], [2.7, 0.2, 0.02]]),
  snap: (v, r) => decay(biquad(noise(0.1, r), "bp", 2400, 2.5), 0.014, v * 0.9),
};
export { struck, held, noise, decay, drum, buf };
