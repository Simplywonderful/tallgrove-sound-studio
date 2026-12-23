// What may be asked for, and how it is checked. Shared by the local and online versions, so it uses nothing from Node.
import { aiEngines } from "./engines/ace.js";
import { EFFECTS, findEffects, effectName } from "./effects.js";
import { STYLES, leads } from "./understand.js";
import { lyricLines } from "./composer.js";
import { checkRequest, checkWords } from "./safety.js";

export class BadRequest extends Error { constructor(message, field) { super(message); this.field = field; } }
export const LICENCES = {
  builtin: "Owned by Tallgrove. Made with our own synthesiser; no samples or outside music used.",
  ai: "Made for Tallgrove with ACE-Step 1.5 (model released under the MIT licence).",
};
export const UUID = /^[0-9a-f-]{36}$/;
export const num = (v, lo, hi, name) => { const n = Number(v); if (v === "" || v == null || !Number.isFinite(n) || n < lo || n > hi) throw new BadRequest(`${name} must be between ${lo} and ${hi}.`, name.toLowerCase()); return n; };
const oneOf = (v, xs, name) => { if (v == null || v === "") return undefined; if (!xs.includes(v)) throw new BadRequest(`Choose a ${name} from the list.`, name); return v; };
export const text = (v, max, name) => { if (v != null && typeof v !== "string") throw new BadRequest(`${name} must be text.`, name.toLowerCase()); const s = (v ?? "").trim(); if (s.length > max) throw new BadRequest(`${name} is too long (${s.length} characters; the most is ${max}).`, name.toLowerCase()); return s; };

/** Checks a request from the page and returns a clean copy with only known fields. */
export function cleanRequest(b, engines = aiEngines()) {
  if (!b || typeof b !== "object" || Array.isArray(b)) throw new BadRequest("Nothing was sent.");
  const kind = oneOf(b.kind, ["song", "music", "effect"], "kind"); if (!kind) throw new BadRequest("Choose a song, music or an effect.", "kind");
  const engine = oneOf(b.engine, ["builtin", "ai-free", "ai-fast"], "engine") ?? "builtin";
  const q = { kind, engine, prompt: text(b.prompt, 500, "Description"), title: text(b.title, 120, "Title") };
  if (kind === "song") { q.lyrics = text(b.lyrics, 3000, "Lyrics"); const n = lyricLines(q.lyrics).length; if (!n) throw new BadRequest("Write at least one line of lyrics.", "lyrics"); if (n > 24) throw new BadRequest(`That is ${n} lines. The most is 24.`, "lyrics"); }
  const unsafe = checkRequest(q); if (unsafe) throw new BadRequest(unsafe.message, unsafe.field);
  if (kind === "effect") {
    if (engine !== "builtin") throw new BadRequest("Sound effects use the built-in engine.", "engine");
    q.effect = oneOf(b.effect, EFFECTS.map((e) => e.id), "effect");
    if (!q.effect) { const hit = findEffects(q.prompt)[0]; if (!hit) throw new BadRequest(q.prompt ? "There is no effect like that yet. Pick the closest one from the list." : "Describe an effect or pick one from the list.", "prompt"); q.effect = hit.id; }
    const def = EFFECTS.find((e) => e.id === q.effect); q.loop = !!b.loop && def.loops; q.seconds = def.loops && b.seconds != null ? num(b.seconds, 1, 30, "Length") : def.seconds;
  } else {
    if (kind === "music" && !q.prompt && !b.style) throw new BadRequest("Describe the music or pick a style.", "prompt");
    const lim = engine === "builtin" ? { min: 5, max: 120 } : engines.find((e) => e.id === engine);
    if (!lim) throw new BadRequest("That engine is not available here.", "engine");
    if (engine !== "builtin" && !lim.ready) throw new BadRequest("The fast AI engine needs a free Hugging Face token. Help explains how to add one.", "engine");
    q.seconds = num(b.seconds ?? 30, lim.min, lim.max, "Length");
    for (const [k, xs] of [["style", Object.keys(STYLES)], ["lead", leads], ["chords", leads], ["drums", ["none", "light", "party", "march", "tick", "afro"]], ["scale", ["major", "minor", "dorian", "mixolydian", "lydian", "pentatonic"]]]) { const v = oneOf(b[k], xs, k); if (v) q[k] = v; }
    if (b.bpm != null && b.bpm !== "") q.bpm = Math.round(num(b.bpm, 50, 170, "Speed"));
    if (b.key != null && b.key !== "") q.key = Math.round(num(b.key, 0, 11, "Key"));
    q.loop = kind === "music" && engine === "builtin" && !!b.loop;
    if (Array.isArray(b.parts) && engine === "builtin") { const p = [...new Set(b.parts)].filter((x) => ["melody", "chords", "bass", "drums"].includes(x)); if (!p.length) throw new BadRequest("Keep at least one part.", "parts"); if (p.length < 4) q.parts = p; }
  }
  q.takes = engine === "builtin" ? Math.round(num(b.takes ?? 2, 1, 4, "Takes")) : 1;
  if (b.seed != null && b.seed !== "") q.seed = Math.round(num(b.seed, 1, 2147483647, "Seed"));
  if (b.parentId != null) { if (!UUID.test(b.parentId)) throw new BadRequest("Unknown sound."); q.parentId = b.parentId; }
  return q;
}
export const autoTitle = (q) => { const s = q.kind === "effect" ? effectName(q.effect) : q.prompt || (q.kind === "song" ? lyricLines(q.lyrics)[0].text : STYLES[q.style].label); const t = s.length > 60 ? s.slice(0, 57).trimEnd() + "…" : s; return t[0].toUpperCase() + t.slice(1); };

/** The trim request for a sound, checked. */
export function editRequest(s, b) {
  const a = num(b?.start ?? 0, 0, s.seconds, "Start"), z = Math.min(s.seconds, num(b?.end ?? s.seconds, 0, s.seconds + 0.05, "End"));
  if (z - a < 0.2) throw new BadRequest("Keep at least 0.2 seconds.", "end"); const half = (z - a) / 2;
  const { settings, timings, ...r } = s.recipe; return { ...r, kind: s.kind, engine: s.engine, loop: false, title: `${s.title.slice(0, 105)} (trimmed)`, parentId: s.id, takes: 1, edit: { start: a, end: z, fadeIn: Math.min(half, num(b?.fadeIn ?? 0, 0, 10, "Fade in")), fadeOut: Math.min(half, num(b?.fadeOut ?? 0, 0, 10, "Fade out")), target: Math.max(-26, Math.min(-18, s.loudness ?? -18)) } };
}
/** The title, notes and favourite to save, checked. */
export function updateRequest(s, b) {
  const title = b.title === undefined ? s.title : text(b.title, 120, "Title"), notes = b.notes === undefined ? s.notes : text(b.notes, 1000, "Notes");
  if (!title) throw new BadRequest("Give it a title.", "title"); const bad = checkWords(title); if (bad.length) throw new BadRequest(`Not right for a children's app: ${bad.join(", ")}.`, "title");
  return { title, notes, favourite: b.favourite === undefined ? s.favourite : !!b.favourite };
}
/** The text for Tallgrove's upload form. */
export function handoverFields(s) {
  const own = s.engine === "builtin";
  return { Title: s.title, "Where it came from": own ? "Made or commissioned by us" : "Made with our own AI image tool", ...(own ? {} : { "Tool and prompt notes": `Tallgrove Sound Studio, ACE-Step 1.5; seed ${s.recipe.seed}` }), Creator: "Tallgrove", "Licence / ownership": own ? "Owned by Tallgrove" : "Made for Tallgrove with ACE-Step 1.5 (MIT)" };
}
export const jobError = (e) => (e.code && e.name !== "AbortError" ? e.message : e.message === "silent" ? "The AI service returned silence. Try again or change the description." : "Something went wrong while making this sound. Try again.");
