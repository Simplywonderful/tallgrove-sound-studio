import http from "node:http";
import { createReadStream, statSync, existsSync } from "node:fs";
import { join, extname, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL(".", import.meta.url));
if (existsSync(join(root, ".env.local"))) process.loadEnvFile(join(root, ".env.local"));
const { createStudio, BadRequest } = await import("./lib/studio.js");
const { understand, resolve, STYLES, leads } = await import("./lib/understand.js");
const { EFFECTS, findEffects } = await import("./lib/effects.js");
const { aiEngines } = await import("./lib/engines/ace.js");
const { LYRICS } = await import("./lib/lyrics.js");

const PORT = Number(process.env.PORT || 4310), HOST = "127.0.0.1", studio = createStudio(process.env.STUDIO_DATA || join(root, "data"));
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".wav": "audio/wav", ".mp3": "audio/mpeg" };
const SAFE = { "x-content-type-options": "nosniff", "referrer-policy": "no-referrer", "cross-origin-resource-policy": "same-origin", "x-frame-options": "DENY", "content-security-policy": "default-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'" };
const json = (res, code, body) => { res.writeHead(code, { ...SAFE, "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }); res.end(JSON.stringify(body)); };
const readBody = async (req) => { let n = 0; const xs = []; for await (const c of req) { n += c.length; if (n > 64 * 1024) throw new BadRequest("That is too much text."); xs.push(c); } try { return xs.length ? JSON.parse(Buffer.concat(xs)) : {}; } catch { throw new BadRequest("That request was not readable."); } };

function sendFile(req, res, file, extra = {}) {
  let st; try { st = statSync(file); } catch { return json(res, 404, { error: "Not found." }); }
  const head = { ...SAFE, "content-type": TYPES[extname(file)] ?? "application/octet-stream", "accept-ranges": "bytes", "cache-control": "no-cache", ...extra }, m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? "");
  let a = 0, z = st.size - 1, code = 200;
  if (m && (m[1] || m[2])) { if (m[1]) { a = +m[1]; if (m[2]) z = Math.min(z, +m[2]); } else a = Math.max(0, st.size - +m[2]); if (a > z) { res.writeHead(416, { "content-range": `bytes */${st.size}` }); return res.end(); } code = 206; head["content-range"] = `bytes ${a}-${z}/${st.size}`; }
  res.writeHead(code, { ...head, "content-length": z - a + 1 }); if (req.method === "HEAD") return res.end();
  createReadStream(file, { start: a, end: z }).on("error", () => res.destroy()).pipe(res);
}
const slug = (s) => s.normalize("NFKD").replace(/[^\w\s-]/g, "").trim().replace(/\s+/g, "-").toLowerCase().slice(0, 60) || "sound";

async function handle(req, res) {
  // Only pages served by this studio may talk to it. This stops other websites in the browser from using it.
  const host = req.headers.host ?? "", ok = [`127.0.0.1:${PORT}`, `localhost:${PORT}`];
  if (!ok.includes(host)) return json(res, 403, { error: "Not allowed." });
  if (!["GET", "HEAD"].includes(req.method) && (!ok.some((h) => req.headers.origin === `http://${h}`) || !/^application\/json/.test(req.headers["content-type"] ?? ""))) return json(res, 403, { error: "Not allowed." });
  const url = new URL(req.url, `http://${host}`), p = url.pathname, key = `${req.method} ${p}`; let m;
  if (key === "GET /api/status") return json(res, 200, { engines: [{ id: "builtin", ready: true, sings: false, min: 5, max: 120 }, ...aiEngines()], storage: studio.storage(), styles: Object.entries(STYLES).map(([id, s]) => ({ id, label: s.label })), instruments: leads, effects: EFFECTS, lyrics: LYRICS });
  if (key === "POST /api/understand") { const b = await readBody(req), t = String(b.prompt ?? "").slice(0, 500); if (b.kind === "effect") return json(res, 200, { effects: findEffects(t).slice(0, 4) }); const u = understand(t), r = resolve({ prompt: t }); return json(res, 200, { ...u, plan: { style: STYLES[r.style].label, lead: r.lead, chords: r.chords, drums: r.drums, bpm: r.bpm ?? Math.round((r.bpmRange[0] + r.bpmRange[1]) / 2 * r.pace) } }); }
  if (key === "GET /api/jobs") return json(res, 200, studio.jobs());
  if (key === "POST /api/jobs") return json(res, 201, studio.make(await readBody(req)));
  if ((m = /^\/api\/jobs\/([\w-]+)\/(cancel|retry)$/.exec(p)) && req.method === "POST") { const j = studio[m[2]](m[1]); return j ? json(res, 200, j) : json(res, 404, { error: "Not found." }); }
  if (key === "GET /api/sounds") return json(res, 200, studio.sounds({ search: url.searchParams.get("q") ?? "", kind: url.searchParams.get("kind") ?? "", favourite: url.searchParams.get("favourite") === "1" }));
  if ((m = /^\/api\/sounds\/([\w-]+)(?:\/(edit|handover))?$/.exec(p))) {
    let out; const [, id, act] = m;
    if (!act && req.method === "GET") out = studio.getSound(id); else if (!act && req.method === "PATCH") out = studio.update(id, await readBody(req)); else if (!act && req.method === "DELETE") out = (await studio.remove(id)) && { ok: true };
    else if (act === "edit" && req.method === "POST") out = studio.edit(id, await readBody(req)); else if (act === "handover" && req.method === "GET") out = await studio.handover(id); else return json(res, 405, { error: "Not allowed." });
    return out ? json(res, 200, out) : json(res, 404, { error: "That sound is not in the library." });
  }
  if ((m = /^\/files\/([0-9a-f-]{36})\.(wav|mp3)$/.exec(p)) && ["GET", "HEAD"].includes(req.method)) { const s = studio.getSound(m[1]); if (!s) return json(res, 404, { error: "Not found." }); if (m[2] === "mp3") await studio.mp3(s.id, true); return sendFile(req, res, studio.path(s.id, m[2]), url.searchParams.has("download") ? { "content-disposition": `attachment; filename="${slug(s.title)}.${m[2]}"` } : {}); }
  if (p.startsWith("/api/") || p.startsWith("/files/") || !["GET", "HEAD"].includes(req.method)) return json(res, 404, { error: "Not found." });
  const pub = join(root, "public"), f = normalize(join(pub, p === "/" ? "index.html" : decodeURIComponent(p))); if (!f.startsWith(pub + sep)) return json(res, 404, { error: "Not found." });
  return sendFile(req, res, f);
}
const server = http.createServer((req, res) => handle(req, res).catch((e) => { if (e instanceof BadRequest) return json(res, 400, { error: e.message, field: e.field }); if (e instanceof URIError) return json(res, 400, { error: "Bad address." }); console.error(e); if (!res.headersSent) json(res, 500, { error: "Something went wrong in the studio. Try again." }); else res.destroy(); }));
// The usual 5 seconds is too short on a busy PC: a connection could close just as the page used it again.
server.keepAliveTimeout = 75_000; server.headersTimeout = 80_000;
server.on("error", (e) => { console.error(e.code === "EADDRINUSE" ? `Port ${PORT} is already in use. The studio may already be open at http://localhost:${PORT}` : e.message); process.exit(1); });
server.listen(PORT, HOST, () => console.log(`Tallgrove Sound Studio is open at http://localhost:${PORT}`));
for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => { studio.close(); server.close(); process.exit(0); });
