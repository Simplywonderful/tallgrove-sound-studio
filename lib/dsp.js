// Signal helpers. Everything works on Float32Array at 44.1 kHz.
export const SR = 44100;
const TAU = Math.PI * 2;

export function rng(seed) {
  let a = (seed >>> 0) || 1;
  const next = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return { next, range: (lo, hi) => lo + next() * (hi - lo), int: (lo, hi) => Math.floor(lo + next() * (hi - lo + 1)), pick: (xs) => xs[Math.floor(next() * xs.length)], chance: (p) => next() < p };
}
export const hash = (s) => { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.codePointAt(0), 16777619); return h >>> 0; };
export const mtof = (m) => 440 * 2 ** ((m - 69) / 12);

export function biquad(x, type, freq, q = 0.707, gainDb = 0) {
  const w = TAU * Math.min(freq, SR * 0.45) / SR, c = Math.cos(w), al = Math.sin(w) / (2 * q), A = 10 ** (gainDb / 40);
  let b0, b1, b2, a0, a1, a2;
  if (type === "lp") { b1 = 1 - c; b0 = b2 = b1 / 2; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; }
  else if (type === "hp") { b0 = b2 = (1 + c) / 2; b1 = -(1 + c); a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; }
  else if (type === "bp") { b0 = al; b1 = 0; b2 = -al; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; }
  else { const s = 2 * Math.sqrt(A) * al; b0 = A * (A + 1 + (A - 1) * c + s); b1 = -2 * A * (A - 1 + (A + 1) * c); b2 = A * (A + 1 + (A - 1) * c - s); a0 = A + 1 - (A - 1) * c + s; a1 = 2 * (A - 1 - (A + 1) * c); a2 = A + 1 - (A - 1) * c - s; }
  b0 /= a0; b1 /= a0; b2 /= a0; a1 /= a0; a2 /= a0;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  const y = new Float32Array(x.length);
  for (let i = 0; i < x.length; i++) { const v = x[i], o = b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = v; y2 = y1; y1 = o; y[i] = o; }
  return y;
}

/** Small room reverb (four combs and two all-passes per side). Returns the wet signal only. */
export function reverb(L, R, { size = 0.8, damp = 0.35 } = {}) {
  const run = (x, spread) => {
    const out = new Float32Array(x.length);
    for (const d0 of [1557, 1617, 1491, 1422]) {
      const d = d0 + spread, buf = new Float32Array(d); let p = 0, lp = 0;
      for (let i = 0; i < x.length; i++) { const v = buf[p]; lp = v * (1 - damp) + lp * damp; buf[p] = x[i] * 0.2 + lp * size; out[i] += v; if (++p === d) p = 0; }
    }
    for (const d0 of [225, 556]) {
      const d = d0 + spread, buf = new Float32Array(d); let p = 0;
      for (let i = 0; i < out.length; i++) { const v = buf[p], u = out[i]; buf[p] = u + v * 0.5; out[i] = v - u * 0.5; if (++p === d) p = 0; }
    }
    return out;
  };
  return [run(L, 0), run(R, 23)];
}

/** Integrated loudness in LUFS, following ITU-R BS.1770 (K-weighting and gating). */
export function loudness(L, R) {
  // The two standard filter stages, re-derived for 44.1 kHz.
  const k = (x) => biquad(biquad(x, "hs", 1681.97, 0.7072, 4), "hp", 38.135, 0.5003);
  const a = k(L), b = k(R), n = Math.round(SR * 0.4), hop = Math.round(SR * 0.1), blocks = [];
  if (a.length < n) { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] ** 2 + b[i] ** 2; return s ? -0.691 + 10 * Math.log10(s / n) : -Infinity; }
  for (let i = 0; i + n <= a.length; i += hop) { let s = 0; for (let j = i; j < i + n; j++) s += a[j] * a[j] + b[j] * b[j]; blocks.push(s / n); }
  const db = (p) => -0.691 + 10 * Math.log10(p), avg = (xs) => xs.reduce((s, v) => s + v, 0) / xs.length;
  const g1 = blocks.filter((p) => p > 0 && db(p) > -70);
  if (!g1.length) return -Infinity;
  const rel = db(avg(g1)) - 10, g2 = g1.filter((p) => db(p) > rel);
  return db(avg(g2));
}
export function peakOf(L, R) { let p = 0; for (let i = 0; i < L.length; i++) p = Math.max(p, Math.abs(L[i]), Math.abs(R[i])); return p; }

/** Look-ahead limiter: turns down before a peak arrives, so nothing clips or snaps. */
export function limit(L, R, ceiling) {
  const look = Math.round(SR * 0.005), rel = Math.exp(-1 / (SR * 0.08)), n = L.length, need = new Float32Array(n + look).fill(1);
  for (let i = 0; i < n; i++) { const p = Math.max(Math.abs(L[i]), Math.abs(R[i])); if (p > ceiling) need[i] = ceiling / p; }
  // Sliding-window minimum over the look-ahead, then a moving average for a smooth approach.
  const q = new Int32Array(n + look); let h = 0, t = 0; const min = new Float32Array(n + look);
  for (let i = 0; i < n + look; i++) { while (t > h && need[q[t - 1]] >= need[i]) t--; q[t++] = i; while (q[h] < i - look) h++; min[i] = need[q[h]]; }
  let g = 1, sum = look; const hist = new Float32Array(look).fill(1); let hp = 0;
  for (let i = 0; i < n; i++) {
    const m = min[i + look]; g = m < g ? m : Math.min(m, 1 - (1 - g) * rel);
    sum += g - hist[hp]; hist[hp] = g; if (++hp === look) hp = 0;
    const v = Math.min(sum / look, need[i]); L[i] *= v; R[i] *= v;
  }
}

/** Child-safe finish: level loudness, a peak ceiling, no rumble, and a soft start and end. */
export function finish(L, R, { target = -18, ceilingDb = -3, loop = false, fadeIn = 0.012, fadeOut = 0.03 } = {}) {
  if (!loop) { L = biquad(L, "hp", 35); R = biquad(R, "hp", 35); }
  const ceiling = 10 ** (ceilingDb / 20);
  let l = loudness(L, R);
  if (Number.isFinite(l)) {
    // Never boost by more than 24 dB, so near-silence is not turned into hiss.
    const g = 10 ** (Math.min(24, target - l) / 20);
    for (let i = 0; i < L.length; i++) { L[i] *= g; R[i] *= g; }
  }
  // Loops are scaled, not limited, so the join stays exact.
  if (loop) { const p = peakOf(L, R); if (p > ceiling) for (let i = 0; i < L.length; i++) { L[i] *= ceiling / p; R[i] *= ceiling / p; } }
  else {
    limit(L, R, ceiling);
    const a = Math.min(L.length >> 1, Math.round(fadeIn * SR)), b = Math.min(L.length >> 1, Math.round(fadeOut * SR)), n = L.length;
    for (let i = 0; i < a; i++) { const g = i / a; L[i] *= g; R[i] *= g; }
    for (let i = 0; i < b; i++) { const g = i / b; L[n - 1 - i] *= g; R[n - 1 - i] *= g; }
  }
  return { L, R, loudness: loudness(L, R), peak: 20 * Math.log10(peakOf(L, R) || 1e-9) };
}

/** Folds everything after `len` back onto the start, so a ringing tail carries over the join. */
export function wrapLoop(x, len) { const y = x.slice(0, len); for (let i = len; i < x.length; i++) y[i % len] += x[i]; return y; }

export function waveform(L, R, n = 200) {
  const out = [], step = L.length / n; let top = 1e-9;
  for (let i = 0; i < n; i++) { let p = 0; for (let j = Math.floor(i * step); j < Math.floor((i + 1) * step); j += 4) p = Math.max(p, Math.abs(L[j]), Math.abs(R[j])); out.push(p); top = Math.max(top, p); }
  return out.map((p) => Math.round(p / top * 1000) / 1000);
}
