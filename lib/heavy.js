// The slow audio work, on bytes in and bytes out. Runs in a worker, on this computer or in a browser.
import { finish, waveform, SR } from "./dsp.js";
import { renderMusic } from "./composer.js";
import { renderEffect } from "./effects.js";
import { toWav, fromWav, toMp3, decodeAudio, resample, tallgroveKbps } from "./files.js";
import { resolve } from "./understand.js";

/** Removes silence at both ends of a clip that came from an AI model. */
function tidy(L, R) {
  let a = 0, z = L.length; const q = 0.003, loud = (i) => Math.abs(L[i]) > q || Math.abs(R[i]) > q;
  while (a < z && !loud(a)) a++; while (z > a && !loud(z - 1)) z--;
  if (z - a < SR / 4) throw new Error("silent"); a = Math.max(0, a - SR * 0.05 | 0); z = Math.min(L.length, z + SR * 0.3 | 0); return [L.slice(a, z), R.slice(a, z)];
}
export async function heavy(w) {
  if (w.task === "mp3") { const { L, R } = fromWav(w.source); return { bytes: toMp3(L, R, tallgroveKbps(L.length / SR) ?? 128) }; }
  let x;
  if (w.task === "render") x = w.recipe.kind === "effect" ? renderEffect(w.recipe) : renderMusic(w.recipe);
  else {
    let L, R, target;
    if (w.task === "import") { const d = await decodeAudio(w.source); [L, R] = tidy(resample(d.L, d.rate), resample(d.R, d.rate)); target = resolve(w.recipe).target; }
    else { const d = fromWav(w.source), a = Math.round(w.edit.start * SR), z = Math.min(d.L.length, Math.round(w.edit.end * SR)); L = d.L.slice(a, z); R = d.R.slice(a, z); target = w.edit.target; }
    x = { ...finish(L, R, { target, fadeIn: w.edit?.fadeIn || 0.012, fadeOut: w.edit?.fadeOut || 0.06 }), timings: [], settings: w.task === "import" ? resolve(w.recipe) : {} }; x.seconds = x.L.length / SR;
  }
  return { bytes: toWav(x.L, x.R), seconds: x.seconds, loudness: x.loudness, peak: x.peak, waveform: waveform(x.L, x.R), settings: x.settings, timings: x.timings };
}
