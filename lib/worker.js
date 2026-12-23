// Heavy audio work happens here, away from the web server, so the page always responds.
import { parentPort, workerData as w } from "node:worker_threads";
import { readFileSync, writeFileSync, renameSync } from "node:fs";
import { heavy } from "./heavy.js";
const save = (path, buf) => { writeFileSync(path + ".part", buf); renameSync(path + ".part", path); };
async function run() {
  const from = w.task === "mp3" ? w.wav : w.source, { bytes, ...r } = await heavy({ ...w, source: from && readFileSync(from) });
  save(w.task === "mp3" ? w.mp3 : w.wav, bytes); return r;
}
run().then((r) => parentPort.postMessage({ ok: true, ...r }), (e) => parentPort.postMessage({ ok: false, error: e.message }));
