import http from "node:http";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { toWav, toMp3 } from "../lib/files.js";
export const root = new URL("..", import.meta.url);
export const tone = (sec = 1, rate = 44100) => { const L = new Float32Array(sec * rate); for (let i = 0; i < L.length; i++) L[i] = 0.3 * Math.sin(i * 2 * Math.PI * 440 / rate); return toWav(L, L); };
const mp3Tone = () => { const L = Float32Array.from({ length: 88200 }, (_, i) => 0.3 * Math.sin(i * 2 * Math.PI * 440 / 44100)); return toMp3(L, L, 128); };
/** A stand-in for the AI host, speaking the same queue protocol. mode: ok, mp3, quota, broken, silent, elsewhere, hang */
export async function fakeAi() {
  const seen = []; const st = { mode: "ok" };
  const s = http.createServer(async (q, r) => {
    const url = `http://127.0.0.1:${s.address().port}`;
    r.setHeader("access-control-allow-origin", "*"); r.setHeader("access-control-allow-headers", "*"); if (q.method === "OPTIONS") return r.end();
    if (q.url === "/config") return r.end(JSON.stringify({ api_prefix: "/gradio_api", dependencies: [{ id: 3, api_name: "generate" }] }));
    if (q.url.endsWith("/queue/join")) { let b = ""; for await (const c of q) b += c; seen.push({ body: JSON.parse(b), auth: q.headers.authorization }); return r.end('{"event_id":"1"}'); }
    if (q.url.includes("/queue/data")) {
      r.writeHead(200, { "content-type": "text/event-stream" }); const say = (o) => r.write(`data: ${JSON.stringify(o)}\n\n`);
      say({ msg: "estimation", rank: 2, rank_eta: 60 }); if (st.mode === "hang") return; say({ msg: "process_starts" });
      if (st.mode === "quota") say({ msg: "process_completed", success: false, title: "ZeroGPU quota exceeded", output: { error: "You have exceeded your ZeroGPU quota" } });
      else if (st.mode === "broken") say({ msg: "process_completed", success: false, title: "worker error", output: { error: "RepositoryNotFoundError" } });
      else say({ msg: "process_completed", success: true, output: { data: [{ url: st.mode === "elsewhere" ? "http://169.254.169.254/x.wav" : `${url}/out.wav` }] } });
      return r.end();
    }
    if (q.url === "/out.wav") return r.end(st.mode === "mp3" ? mp3Tone() : st.mode === "silent" ? toWav(new Float32Array(44100), new Float32Array(44100)) : tone(2, 44100));
    r.statusCode = 404; r.end();
  });
  await new Promise((ok) => s.listen(0, "127.0.0.1", ok)); return { url: `http://127.0.0.1:${s.address().port}`, seen, st, close: () => { s.closeAllConnections(); s.close(); } };
}
export async function startStudio(port, env = {}, dir = mkdtempSync(join(tmpdir(), "studio-"))) {
  const p = spawn(process.execPath, ["server.js"], { cwd: root, env: { ...process.env, HF_TOKEN: "", PORT: String(port), STUDIO_DATA: dir, ...env }, stdio: ["ignore", "pipe", "pipe"] }), base = `http://localhost:${port}`;
  await new Promise((ok, no) => { p.stdout.on("data", ok); p.on("exit", () => no(new Error("server stopped"))); setTimeout(() => no(new Error("slow start")), 20000).unref(); });
  const call = async (path, method = "GET", body, headers = {}) => { const r = await fetch(base + path, { method, headers: { origin: base, "content-type": "application/json", ...headers }, body: body && JSON.stringify(body) }); return { status: r.status, body: await r.json().catch(() => null) }; };
  const done = async (id, ms = 50000) => { const end = Date.now() + ms; for (;;) { const j = (await call("/api/jobs")).body.find((x) => x.id === id); if (!["waiting", "working"].includes(j.status)) return j; if (Date.now() > end) throw new Error(`timed out: ${JSON.stringify(j)}`); await new Promise((r) => setTimeout(r, 150)); } };
  const stop = (rm = true) => new Promise((ok) => { p.once("exit", () => { if (rm) rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); ok(); }); p.kill(); });
  return { base, dir, call, done, stop };
}
