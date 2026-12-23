// Writes a short piece of music from a recipe. The same recipe and seed always give the same music.
import { SR, rng, hash, mtof, reverb, finish, wrapLoop } from "./dsp.js";
import { instruments, drums } from "./instruments.js";
import { resolve } from "./understand.js";

const SCALES = { major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10], dorian: [0, 2, 3, 5, 7, 9, 10], mixolydian: [0, 2, 4, 5, 7, 9, 10], lydian: [0, 2, 4, 6, 7, 9, 11], pentatonic: [0, 2, 4, 5, 7, 9, 11] };
// Chords as scale steps (0 is the home chord). Every phrase ends ready to return home.
/** Room left for the last note to ring, included in the length you ask for. */
const TAIL = 1.6;
const PROGRESSIONS = {
  major: [[0, 3, 0, 4], [0, 5, 3, 4], [0, 4, 5, 3], [0, 3, 4, 0], [0, 2, 3, 4]], minor: [[0, 5, 3, 4], [0, 3, 0, 6], [0, 5, 2, 6]],
  dorian: [[0, 3, 0, 3], [0, 3, 6, 0], [0, 1, 3, 0]], mixolydian: [[0, 6, 3, 0], [0, 3, 6, 0], [0, 4, 6, 3]], lydian: [[0, 1, 0, 4], [0, 1, 4, 0]], pentatonic: [[0, 3, 0, 4], [0, 5, 3, 0], [0, 4, 3, 0]],
};
const RHYTHMS = { 3: [[2, 1], [1, 1, 1], [3], [1, 0.5, 0.5, 1], [2, 0.5, 0.5]], 4: [[1, 1, 1, 1], [1, 0.5, 0.5, 1, 1], [1, 1, 2], [0.5, 0.5, 1, 0.5, 0.5, 1], [1.5, 0.5, 1, 1], [2, 1, 1]] };
const AFRO = [[0.5, 0.5, 1, 0.5, 0.5, 1], [1, 0.5, 1, 0.5, 1], [0.5, 1, 0.5, 1, 1], [1, 0.5, 0.5, 0.5, 1, 0.5]];

export function syllables(word) {
  const w = word.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z]/g, "");
  if (!w) return word.trim() ? 1 : 0;
  const g = w.replace(/(?:[^laeiouy]es|[^laeiouytd]ed|[^laeiouy]e)$/, (m) => (m.length > 1 ? m[0] : "")).match(/[aeiouy]{1,2}/g);
  return Math.max(1, g ? g.length : 1);
}
export function lyricLines(text) {
  return String(text ?? "").split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !/^\[.*\]$/.test(l)).map((l) => ({ text: l, syllables: Math.max(1, l.split(/\s+/).reduce((n, w) => n + syllables(w), 0)) }));
}

function plan(recipe) {
  const s = resolve(recipe), r = rng(recipe.seed), scale = SCALES[s.scale];
  let bpm = s.bpm ?? Math.round(r.range(...s.bpmRange) * s.pace);
  const key = recipe.key ?? r.pick([0, 2, 3, 5, 7]); // C, D, E flat, F, G
  const lines = recipe.kind === "song" ? lyricLines(recipe.lyrics) : [];
  const barSec = () => (60 / bpm) * s.meter;
  const room = recipe.loop ? recipe.seconds : Math.max(2, recipe.seconds - TAIL);
  let bars = Math.max(2, Math.round(room / barSec()));
  const intro = lines.length ? 2 : 0;
  if (lines.length) bars = intro + lines.length * 2 + 2;
  // Nudge the speed slightly so whole bars fill the requested length exactly.
  else if (recipe.bpm == null) bpm = (bars * s.meter * 60) / room;
  return { s, r, scale, bpm, key, lines, bars, intro, barSec: barSec() };
}

export function compose(recipe) {
  const p = plan(recipe), { s, scale, bars, key, lines, intro } = p, beat = 60 / p.bpm, events = [], timings = [];
  const deg = (d, base) => base + key + 12 * Math.floor(d / 7) + scale[((d % 7) + 7) % 7];
  const sectionLen = 4, order = ["A", "A", "B", "A"], song = {};
  for (const id of ["A", "B"]) {
    const r = rng(hash(`${recipe.seed}/${id}`)), prog = PROGRESSIONS[s.scale][r.int(0, PROGRESSIONS[s.scale].length - 1)];
    const bank = s.style === "afro" && s.meter === 4 ? AFRO : RHYTHMS[s.meter], motif = [r.pick(bank), r.pick(bank)];
    song[id] = { prog, motif, shape: r.pick([[0, 1, 1, -1], [0, -1, 1, 1], [0, 2, -1, -1], [0, 1, -1, 1]]), start: id === "B" ? r.pick([4, 5]) : r.pick([0, 2, 4]), seed: r.int(1, 1e9) };
  }
  const penta = s.scale !== "dorian" && s.scale !== "minor" ? new Set([0, 1, 2, 4, 5]) : new Set([0, 2, 3, 4, 6]);
  const near = (d, set) => { for (let o = 0; o < 5; o++) for (const q of [d - o, d + o]) if (set.has(((q % 7) + 7) % 7)) return q; return d; };
  const add = (part, name, t, dur, note, v, pan = 0) => events.push({ part, name, t, dur, note, v, pan });
  let last = song.A.start;

  for (let b = 0; b < bars; b++) {
    const t0 = b * s.meter * beat, body = b - intro, sec = song[order[Math.floor(Math.max(0, body) / sectionLen) % 4]], inPhrase = ((body % sectionLen) + sectionLen) % sectionLen;
    const lastBar = b === bars - 1, ending = lastBar && !recipe.loop;
    const chord = ending || body < 0 ? (body === -1 ? 4 : 0) : sec.prog[inPhrase], tones = new Set([chord % 7, (chord + 2) % 7, (chord + 4) % 7]);
    const lift = order[Math.floor(Math.max(0, body) / sectionLen) % 4] === "B" ? 1.08 : 1, r = rng(hash(`${recipe.seed}/bar/${b}`)), human = () => r.range(-0.006, 0.006);

    // Chords
    const voicing = [chord, chord + 2, chord + 4].map((d) => { let n = deg(d, 48); while (n < 52) n += 12; while (n > 66) n -= 12; return n; }).sort((x, y) => x - y);
    if (ending) voicing.forEach((n, i) => add("chords", s.chords, t0 + i * 0.03, s.meter * beat, n, 0.55, -0.2));
    else if (["strings", "brass", "flute", "clarinet"].includes(s.chords)) voicing.forEach((n) => add("chords", s.chords, t0, s.meter * beat * 0.98, n, 0.5, -0.25));
    else if (s.meter === 3) for (let i = 0; i < 6; i++) add("chords", s.chords, t0 + i * beat / 2 + human(), beat, voicing[[0, 1, 2, 1, 2, 1][i]], i ? 0.34 : 0.46, -0.25);
    else if (s.style === "calm" || s.style === "nature") for (let i = 0; i < 8; i++) add("chords", s.chords, t0 + i * beat / 2 + human(), beat, voicing[[0, 1, 2, 1, 0, 1, 2, 1][i]] + (i === 6 ? 12 : 0), i % 4 ? 0.32 : 0.44, -0.25);
    else for (const [at, v] of s.style === "afro" ? [[0, 0.5], [0.75, 0.34], [1.5, 0.42], [2.5, 0.42], [3.25, 0.34]] : [[0, 0.46], [1, 0.38], [1.5, 0.3], [2.5, 0.34], [3, 0.4]]) voicing.forEach((n, i) => add("chords", s.chords, t0 + at * beat + i * 0.008 + human(), beat * 0.6, n, v * 0.8, -0.25));
    if (s.pad) voicing.slice(0, 2).forEach((n, i) => add("chords", "pad", t0, s.meter * beat, n, 0.42, i ? 0.4 : -0.4));

    // Bass
    const root = (() => { let n = deg(chord, 36); while (n > 47) n -= 12; while (n < 34) n += 12; return n; })();
    if (ending) add("bass", "bass", t0, s.meter * beat * 0.9, root, 0.7);
    else if (s.meter === 3 || s.style === "calm" || s.style === "nature") add("bass", "bass", t0, s.meter * beat * 0.8, root, 0.55);
    else for (const [at, up, v] of s.style === "afro" ? [[0, 0, 0.75], [1.5, 7, 0.55], [2, 0, 0.6], [3, 7, 0.5], [3.5, 12, 0.45]] : [[0, 0, 0.72], [2, 7, 0.6]]) add("bass", "bass", t0 + at * beat, beat * 0.7, root + up, v);

    // Drums
    const hit = (n, at, v, pan = 0, arg) => events.push({ part: "drums", drum: n, t: t0 + at * beat + human() * 0.6, v: v * r.range(0.9, 1.05), pan, arg });
    if (s.drums !== "none" && !ending && body >= 0) {
      const beats = Array.from({ length: s.meter }, (_, i) => i);
      if (s.drums === "light") beats.forEach((i) => { hit("shaker", i, 0.5, 0.3); hit("shaker", i + 0.5, 0.35, 0.3); if (i % 2) hit("clap", i, 0.4, -0.1); else hit("kick", i, 0.4); });
      if (s.drums === "party") beats.forEach((i) => { hit("kick", i, 0.62); hit("shaker", i + 0.5, 0.55, 0.3); if (i % 2) hit("clap", i, 0.58, -0.1); });
      if (s.drums === "march") beats.forEach((i) => { hit(i % 2 ? "conga" : "kick", i, 0.6); if (i === s.meter - 1) { hit("conga", i + 0.5, 0.35, 0.2, true); hit("conga", i + 0.75, 0.35, 0.2, true); } });
      if (s.drums === "tick") beats.forEach((i) => { hit("block", i, i % 2 ? 0.35 : 0.5, 0.25); if (i % 2) hit("snap", i, 0.4, -0.2); });
      if (s.drums === "afro") {
        for (const at of [0, 0.75, 1.5, 2.5, 3]) if (at < s.meter) hit("bell", at, at ? 0.4 : 0.55, 0.45);
        for (let i = 0; i < s.meter * 2; i++) hit("shaker", i / 2, i % 2 ? 0.55 : 0.35, 0.3);
        beats.forEach((i) => { if (i % 2 === 0) hit("kick", i, 0.6); hit("conga", i + 0.5, 0.45, -0.35, i % 2 === 1); });
        if (inPhrase === 3) { hit("talking", s.meter - 1.5, 0.6, -0.15, true); hit("talking", s.meter - 0.75, 0.55, -0.15, false); }
      }
    }

    // Melody
    if (body < 0) continue;
    if (lines.length) {
      const li = Math.floor(body / 2); if (li >= lines.length) { if (ending) add("melody", s.lead, t0, s.meter * beat, deg(0, 60), 0.7, 0.1); continue; }
      if (body % 2) continue; // each line of words covers two bars
      const n = Math.min(32, lines[li].syllables), room = s.meter * 2 - 1, step = n <= room ? 1 : n <= room * 2 ? 0.5 : 0.25, span = n * step;
      const at0 = 0, r2 = rng(sec.seed + (li % 4) * 97), arc = r2.pick([1, 1, -1]);
      let d = near(last, tones);
      for (let i = 0; i < n; i++) {
        const at = at0 + i * step, c2 = at >= s.meter ? sec.prog[(inPhrase + 1) % 4] : chord, set = new Set([c2 % 7, (c2 + 2) % 7, (c2 + 4) % 7]);
        if (i) d += r2.pick([0, 1, 1, -1, 2, -1]) * (i < n / 2 ? arc : -arc);
        d = Math.max(-1, Math.min(8, d)); d = at % 1 === 0 && at % 2 === 0 ? near(d, set) : near(d, penta);
        if (i === n - 1) d = near(li % 2 ? 0 + (d > 4 ? 7 : 0) : d, li % 2 ? new Set([0]) : set);
        add("melody", s.lead, t0 + at * beat, (i === n - 1 ? Math.max(step, room + 1 - span) : step) * beat * 0.95, deg(d, 60), at % s.meter === 0 ? 0.85 : 0.72, 0.1);
      }
      last = d; timings.push({ text: lines[li].text, start: t0, end: t0 + s.meter * 2 * beat }); continue;
    }
    if (ending) { add("melody", s.lead, t0, s.meter * beat, deg(last > 4 ? 7 : 0, 60), 0.75, 0.1); continue; }
    const rhythm = inPhrase === 3 ? (s.meter === 3 ? [3] : [1, 1, 2]) : sec.motif[inPhrase % 2], r3 = rng(sec.seed + (inPhrase % 2) * 31 + (inPhrase === 3 ? 7 : 0));
    let d = inPhrase === 0 ? sec.start : last + sec.shape[inPhrase], at = 0;
    rhythm.forEach((len, i) => {
      if (i) d += r3.pick([1, 1, -1, -1, 2, -2, 0]);
      d = Math.max(-1, Math.min(9, d)); d = Number.isInteger(at) && at % 2 === 0 ? near(d, tones) : near(d, penta);
      if (inPhrase === 3 && i === rhythm.length - 1) d = near(d, tones);
      add("melody", s.lead, t0 + at * beat + human(), len * beat * 0.95, deg(d, 60), (at === 0 ? 0.84 : 0.7) * lift, 0.1);
      if (s.style === "celebration" && lift > 1) add("melody", "bells", t0 + at * beat, len * beat, deg(d, 60), 0.3, 0.35);
      at += len;
    });
    last = d;
  }
  return { events, timings, seconds: bars * s.meter * beat, settings: { ...s, bpm: Math.round(p.bpm), key, bars } };
}

export function renderMusic(recipe) {
  const { events, timings, seconds, settings } = compose(recipe), parts = new Set(recipe.parts?.length ? recipe.parts : ["melody", "chords", "bass", "drums"]);
  const len = Math.round(seconds * SR), total = len + Math.round((recipe.loop ? 3 : TAIL) * SR);
  let L = new Float32Array(total), R = new Float32Array(total); const sL = new Float32Array(total), sR = new Float32Array(total), cache = new Map(), r = rng(recipe.seed + 5);
  const level = { melody: 0.95, chords: 0.72, bass: 0.8, drums: 0.7 }, send = { melody: 0.5, chords: 0.45, bass: 0.05, drums: 0.18 };
  for (const e of events) {
    if (!parts.has(e.part)) continue;
    const id = e.drum ? `${e.drum}${e.arg ?? ""}` : `${e.name}/${e.note}/${e.dur.toFixed(2)}`;
    let y = cache.get(id); if (!y) { y = e.drum ? drums[e.drum](1, r, e.arg) : instruments[e.name](mtof(e.note), e.dur, 1, r); cache.set(id, y); }
    const at = Math.max(0, Math.round(e.t * SR)), g = e.v * level[e.part], a = (e.pan + 1) * Math.PI / 4, gl = g * Math.cos(a), gr = g * Math.sin(a), w = send[e.part];
    for (let i = 0; i < y.length && at + i < total; i++) { const v = y[i], j = at + i; L[j] += v * gl; R[j] += v * gr; sL[j] += v * gl * w; sR[j] += v * gr * w; }
  }
  const [wL, wR] = reverb(sL, sR, { size: settings.pad ? 0.86 : 0.76 });
  for (let i = 0; i < total; i++) { L[i] += wL[i]; R[i] += wR[i]; }
  if (recipe.loop) { L = wrapLoop(L, len); R = wrapLoop(R, len); }
  return { ...finish(L, R, { target: settings.target, loop: !!recipe.loop, fadeOut: 0.6 }), seconds: L.length / SR, settings, timings };
}
