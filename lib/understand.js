// Turns a description into settings, and reports which words it used and which it did not.
import { melodic } from "./instruments.js";

export const STYLES = {
  lullaby: { label: "Lullaby", bpm: [66, 78], meter: 3, scale: "major", lead: "music box", chords: "piano", pad: true, drums: "none", target: -21 },
  playful: { label: "Playful", bpm: [112, 126], meter: 4, scale: "major", lead: "xylophone", chords: "ukulele", pad: false, drums: "light", target: -18 },
  afro: { label: "Highlife bounce", bpm: [106, 118], meter: 4, scale: "major", lead: "thumb piano", chords: "guitar", pad: false, drums: "afro", target: -18 },
  adventure: { label: "Adventure", bpm: [118, 132], meter: 4, scale: "mixolydian", lead: "brass", chords: "strings", pad: false, drums: "march", target: -18 },
  calm: { label: "Calm focus", bpm: [72, 84], meter: 4, scale: "pentatonic", lead: "piano", chords: "guitar", pad: true, drums: "none", target: -21 },
  celebration: { label: "Celebration", bpm: [122, 134], meter: 4, scale: "major", lead: "marimba", chords: "ukulele", pad: false, drums: "party", target: -18 },
  curious: { label: "Curious", bpm: [92, 104], meter: 4, scale: "dorian", lead: "clarinet", chords: "marimba", pad: false, drums: "tick", target: -19 },
  nature: { label: "Gentle nature", bpm: [78, 90], meter: 4, scale: "lydian", lead: "flute", chords: "guitar", pad: true, drums: "none", target: -20 },
};
const STYLE_WORDS = {
  lullaby: "lullaby lullabies sleep sleepy sleeping bedtime night nighttime goodnight cradle dream dreamy baby snooze",
  playful: "playful fun happy cheerful silly bouncy cute nursery rhyme kids children childrens play game sunny funny upbeat",
  afro: "afro afrobeat afrobeats highlife african africa nigerian nigeria juju yoruba igbo hausa lagos naija percussion percussive",
  adventure: "adventure adventurous epic brave hero heroic quest journey explore explorer pirate space rocket bold",
  calm: "calm calming focus focused study studying reading quiet peaceful relaxing relax meditation breathing slowdown background ambient",
  celebration: "celebration celebrate party birthday dance dancing win winner victory festival joyful excited",
  curious: "curious curiosity mystery mysterious puzzle thinking quiz detective sneaky question wonder science",
  nature: "nature forest garden tree trees river rain meadow butterfly bird birds flower flowers ocean sea morning sunrise",
};
const INSTRUMENT_WORDS = { "music box": ["music box", "musicbox"], xylophone: ["xylophone", "glockenspiel"], marimba: ["marimba", "balafon"], "thumb piano": ["thumb piano", "kalimba", "mbira", "agidigbo"], bells: ["bells", "bell", "chimes"], piano: ["piano", "keyboard"], ukulele: ["ukulele", "uke"], guitar: ["guitar"], flute: ["flute", "recorder", "oja"], whistle: ["whistle", "whistling"], clarinet: ["clarinet"], strings: ["strings", "violin", "orchestra", "orchestral"], brass: ["trumpet", "brass", "horn"] };
const TEMPO = [["very slow", 0.75], ["very fast", 1.25], ["slow", 0.86], ["slower", 0.86], ["fast", 1.14], ["faster", 1.14], ["quick", 1.12], ["energetic", 1.1], ["lively", 1.08]];
const DRUM_WORDS = { none: ["no drums", "without drums", "no percussion"], afro: ["talking drum", "congas", "conga", "djembe", "shekere"], light: ["hand claps", "claps", "clapping", "shaker"], party: ["drums", "drum", "beat"] };
const SCALE_WORDS = { minor: ["minor", "sad", "gentle sadness", "melancholy"], major: ["major"], pentatonic: ["pentatonic"] };
const IGNORE = new Set("a an the and or of for to in on at with by from about into like some very more less it is are be that this these my our your make create music song tune track sound melody instrumental theme app child kids children young simple short long soft warm gentle nice sweet lovely little big style feel feeling mood loop looping background intro opening while when learning lesson story time no without".split(" "));

export function understand(text = "") {
  const t = ` ${text.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/['’]/g, "").replace(/[^a-z0-9]+/g, " ").trim()} `;
  const used = new Set(), out = {}, has = (p) => t.includes(` ${p} `), take = (p) => p.split(" ").forEach((w) => used.add(w));
  const scores = Object.entries(STYLE_WORDS).map(([id, ws]) => { const hit = ws.split(" ").filter(has); hit.forEach(take); return [id, hit.length + (id === "playful" ? -0.5 : 0)]; }).sort((a, b) => b[1] - a[1]);
  if (scores[0][1] > 0) out.style = scores[0][0];
  const inst = [];
  for (const [name, ws] of Object.entries(INSTRUMENT_WORDS)) for (const w of ws) if (has(w)) { take(w); if (!inst.includes(name)) inst.push(name); }
  inst.sort((a, b) => Math.min(...INSTRUMENT_WORDS[a].map((w) => t.indexOf(` ${w} `)).filter((x) => x >= 0)) - Math.min(...INSTRUMENT_WORDS[b].map((w) => t.indexOf(` ${w} `)).filter((x) => x >= 0)));
  if (inst[0]) out.lead = inst[0]; if (inst[1]) out.chords = inst[1];
  for (const [w, k] of TEMPO) if (has(w)) { take(w); out.pace = k; break; }
  const bpm = t.match(/ (\d{2,3}) ?bpm /); if (bpm) { out.bpm = Math.max(50, Math.min(170, +bpm[1])); used.add(bpm[1]); used.add("bpm"); used.add(`${bpm[1]}bpm`); }
  for (const [k, ws] of Object.entries(DRUM_WORDS)) { const w = ws.find(has); if (w) { take(w); out.drums = k; break; } }
  for (const [k, ws] of Object.entries(SCALE_WORDS)) { const w = ws.find(has); if (w) { take(w); out.scale = k; break; } }
  if (has("waltz")) { out.meter = 3; used.add("waltz"); }
  const unused = [...new Set(t.trim().split(" ").filter((w) => w.length > 2 && !used.has(w) && !IGNORE.has(w)))];
  return { settings: out, used: [...used], unused };
}

export function resolve(req) {
  const { settings: heard } = understand(req.prompt), pick = (k) => req[k] ?? heard[k];
  const style = pick("style") ?? "playful", s = STYLES[style];
  const lead = pick("lead") ?? s.lead; let chords = pick("chords") ?? s.chords;
  if (chords === lead) chords = lead === "guitar" ? "piano" : "guitar";
  return { style, lead, chords, meter: pick("meter") ?? s.meter, scale: pick("scale") ?? s.scale, drums: pick("drums") ?? s.drums, pad: s.pad, target: s.target, bpmRange: s.bpm, pace: heard.pace ?? 1, bpm: pick("bpm") ?? null };
}
export const leads = melodic;
