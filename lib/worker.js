// Heavy audio work happens here, away from the web server, so the page always responds.
import { parentPort, workerData as w } from "node:worker_threads";
import { readFileSync, writeFileSync, renameSync } from "node:fs";
import { finish, waveform, SR } from "./dsp.js";
import { renderMusic } from "./composer.js";
import { renderEffect } from "./effects.js";
import { toWav, fromWav, toMp3, decodeAudio, resample, tallgroveKbps } from "./files.js";
import { resolve } from "./understand.js";

const save = (path, buf) => { writeFileSync(path + ".part", buf); renameSync(path + ".part", path); };
/** Removes silence at both ends of a clip that came from an AI model. */
function tidy(L, R) {
  let a = 0, z = L.length; const q = 0.003, loud = (i) => Math.abs(L[i]) > q || Math.abs(R[i]) > q;
  while (a < z && !loud(a)) a++; while (z > a && !loud(z - 1)) z--;
  if (z - a < SR / 4) throw new Error("silent"); a = Math.max(0, a - SR * 0.05 | 0); z = Math.min(L.length, z + SR * 0.3 | 0); return [L.slice(a, z), R.slice(a, z)];
}
async function run() {
  if (w.task === "mp3") { const { L, R } = fromWav(readFileSync(w.wav)); save(w.mp3, toMp3(L, R, tallgroveKbps(L.length / SR) ?? 128)); return {}; }
  let x;
  if (w.task === "render") x = w.recipe.kind === "effect" ? renderEffect(w.recipe) : renderMusic(w.recipe);
  else {
    let L, R, target;
    if (w.task === "import") { const d = await decodeAudio(readFileSync(w.source)); [L, R] = tidy(resample(d.L, d.rate), resample(d.R, d.rate)); target = resolve(w.recipe).target; }
    else { const d = fromWav(readFileSync(w.source)), a = Math.round(w.edit.start * SR), z = Math.min(d.L.length, Math.round(w.edit.end * SR)); L = d.L.slice(a, z); R = d.R.slice(a, z); target = w.edit.target; }
    x = { ...finish(L, R, { target, fadeIn: w.edit?.fadeIn || 0.012, fadeOut: w.edit?.fadeOut || 0.06 }), timings: [], settings: w.task === "import" ? resolve(w.recipe) : {} }; x.seconds = x.L.length / SR;
  }
  save(w.wav, toWav(x.L, x.R));
  return { seconds: x.seconds, loudness: x.loudness, peak: x.peak, waveform: waveform(x.L, x.R), settings: x.settings, timings: x.timings };
}
run().then((r) => parentPort.postMessage({ ok: true, ...r }), (e) => parentPort.postMessage({ ok: false, error: e.message }));
