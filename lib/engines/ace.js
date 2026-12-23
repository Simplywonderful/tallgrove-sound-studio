// ACE-Step 1.5: an open music model under the MIT licence, run on free public hosts.
// Only the description, lyrics and settings are sent. Nothing else leaves this computer.
import { runGradio, readResult } from "./gradio.js";
import { resolve, STYLES } from "../understand.js";

const env = globalThis.process?.env ?? {};
const HOSTS = {
  "ai-free": env.ACE_FREE_URL || "https://werecooking-ace-step-cpu.hf.space",
  "ai-fast": env.ACE_FAST_URL || "https://victor-ace-step-jam.hf.space",
};
const token = () => env.HF_TOKEN?.trim() || undefined;

export function caption(req) {
  const s = resolve(req), words = [req.prompt?.trim(), `${STYLES[s.style].label.toLowerCase()} children's music`, req.kind === "song" ? "warm clear friendly voice, simple melody, easy to sing along" : "instrumental, simple melody"];
  return words.filter(Boolean).join(", ").slice(0, 600);
}
export async function makeAce(engine, req, { signal, onProgress, host: at }) {
  const s = resolve(req), song = req.kind === "song", lyrics = song ? req.lyrics : "[Instrumental]", bpm = s.bpm ?? Math.round((s.bpmRange[0] + s.bpmRange[1]) / 2 * s.pace), host = (at ?? HOSTS[engine]).replace(/\/+$/, "");
  const free = engine === "ai-free", auth = free ? undefined : token();
  const out = free
    ? await runGradio(host, "generate", [caption(req), lyrics, bpm, req.seconds, req.seed, 8, "None (no LoRA)", "acestep-5Hz-lm-1.7B-Q8_0.gguf"], { signal, onProgress, timeoutMs: 6 * 3600_000 })
    : await runGradio(host, "generate", [`${caption(req)}, ${bpm} bpm`, lyrics, req.seconds, 8, 7, req.seed, "", 0.8], { token: auth, signal, onProgress, timeoutMs: 600_000 });
  return readResult(host, out?.[0], { token: auth, signal });
}
export const aiEngines = () => [
  { id: "ai-free", ready: true, sings: true, min: 10, max: 30 },
  { id: "ai-fast", ready: !!token(), sings: true, min: 10, max: 120 },
];
