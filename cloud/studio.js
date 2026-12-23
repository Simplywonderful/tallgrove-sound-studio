// The studio without a server: sounds are made in this browser and kept in Supabase.
// It answers the same requests as server.js, so both versions share one set of pages.
import { makeAce } from "../lib/engines/ace.js";
import { EFFECTS, findEffects } from "../lib/effects.js";
import { STYLES, leads, understand, resolve } from "../lib/understand.js";
import { LYRICS } from "../lib/lyrics.js";
import { TALLGROVE_MAX } from "../lib/files.js";
import { BadRequest, LICENCES, cleanRequest, autoTitle, editRequest, updateRequest, handoverFields, jobError } from "../lib/request.js";

const BUCKET = "studio-sounds", MIME = { wav: "audio/wav", mp3: "audio/mpeg" }, LINK_HOURS = 6;
const ENGINES = [{ id: "builtin", ready: true, sings: false, min: 5, max: 120 }, { id: "ai-free", ready: true, sings: true, min: 10, max: 30 }];
const ACTIVE = ["waiting", "working"], slug = (s) => s.normalize("NFKD").replace(/[^\w\s-]/g, "").trim().replace(/\s+/g, "-").toLowerCase().slice(0, 60) || "sound";
const seedOf = () => 1 + crypto.getRandomValues(new Uint32Array(1))[0] % 2147483000;
const friendly = (e) => {
  const m = String(e?.message ?? e);
  if (/fetch|network|load failed/i.test(m)) return "Your library can't be reached. Check your internet connection and try again.";
  if (/row-level security|permission denied|unauthori[sz]ed/i.test(m)) return "This account is not allowed to use the studio.";
  if (/jwt|token/i.test(m)) return "You have been signed out. Reload the page and sign in again.";
  if (/exceeded|quota|too large|size/i.test(m)) return "There is no room left for this sound. Delete some you don't need.";
  return "The library had a problem. Try again.";
};
class LibraryError extends Error { constructor(e) { super(friendly(e)); this.code = "library"; this.detail = e; } }
const good = ({ data, error }) => { if (error) { console.warn("library:", error.message); throw new LibraryError(error); } return data; };

export function createCloudStudio(sb, user, { newWorker, aiHost }) {
  const files = () => sb.storage.from(BUCKET), at = (id, ext) => `${user.id}/${id}.${ext}`, keep = `studio-jobs-${user.id}`;
  const cache = new Map(), live = new Map(), local = [], ais = []; let busy = false, aiBusy = false;

  // ---- jobs: kept in this tab, so a refresh shows what was interrupted
  let jobs = []; try { jobs = JSON.parse(sessionStorage.getItem(keep)) ?? []; } catch { /* nothing saved */ }
  const CLOSED = "The page was closed or reloaded before this finished.", interrupt = (xs, cut = []) => xs.map((j) => (ACTIVE.includes(j.status) || (j.status === "failed" && cut.includes(j.id)) ? { ...j, status: "failed", error: CLOSED } : j)); jobs = interrupt(jobs);
  let leaving = false, cut = []; const store = (xs) => { try { sessionStorage.setItem(keep, JSON.stringify(xs)); } catch { /* full or private */ } }, saveJobs = () => { jobs = jobs.slice(0, 30); if (!leaving) store(jobs); }; saveJobs();
  // Leaving cuts connections before "pagehide", which would look like an internet problem. So remember what was running
  // when leaving was asked for. If the person stays, the list is made afresh next time.
  addEventListener("beforeunload", () => { cut = jobs.filter((j) => ACTIVE.includes(j.status)).map((j) => j.id); });
  addEventListener("pagehide", () => { store(interrupt(jobs, cut)); leaving = true; }); addEventListener("pageshow", () => { if (leaving) { leaving = false; saveJobs(); } });
  const set = (j, v) => { Object.assign(j, v); saveJobs(); }, showJob = (j) => ({ ...j, progress: live.get(j.id)?.progress ?? null });
  const active = () => jobs.some((j) => ACTIVE.includes(j.status)) || pending.size > 0;

  // ---- one heavy task at a time; things a person is waiting for go first
  const heavy = (data, { first = false, signal } = {}) => new Promise((ok, no) => { const t = { data, ok, no, signal, first }; if (first) { const i = local.findIndex((x) => !x.first); local.splice(i < 0 ? local.length : i, 0, t); } else local.push(t); pump(); });
  function pump() {
    if (busy || !local.length) return; const t = local.shift(); if (t.signal?.aborted) { t.no(new Error("stopped")); return pump(); }
    busy = true; const w = newWorker(); let over = false;
    const end = (f, v) => { if (over) return; over = true; busy = false; t.signal?.removeEventListener("abort", stop); w.terminate(); f(v); pump(); }, stop = () => end(t.no, new Error("stopped"));
    t.signal?.addEventListener("abort", stop); w.onmessage = ({ data: m }) => (m.ok ? end(t.ok, m) : end(t.no, new Error(m.error))); w.onerror = (e) => end(t.no, new Error(e.message || "The audio engine stopped early.")); w.postMessage(t.data);
  }

  // ---- library
  const row = (r) => ({ id: r.id, title: r.title, kind: r.kind, engine: r.engine, recipe: r.recipe, seconds: r.seconds, loudness: r.loudness, peak: r.peak, loops: r.loops, favourite: r.favourite, notes: r.notes, licence: r.licence, waveform: r.waveform, parentId: r.parent_id, createdAt: r.created_at, wavBytes: r.wav_bytes, mp3Bytes: r.mp3_bytes });
  /** Adds private links that stop working after a few hours. The page needs them ready before a tap, or phones refuse to play. */
  async function withLinks(xs) {
    const need = xs.filter((s) => !(cache.get(s.id)?.until > Date.now() && cache.get(s.id).links.mp3 === undefined === !s.mp3Bytes));
    if (need.length) {
      const paths = need.flatMap((s) => [at(s.id, "wav"), ...(s.mp3Bytes ? [at(s.id, "mp3")] : [])]), got = good(await files().createSignedUrls(paths, LINK_HOURS * 3600)), by = new Map(got.map((g) => [g.path, g.signedUrl]));
      for (const s of need) cache.set(s.id, { until: Date.now() + (LINK_HOURS - 1) * 3600_000, links: { wav: by.get(at(s.id, "wav")) ?? undefined, mp3: by.get(at(s.id, "mp3")) ?? undefined } });
    }
    return xs.map((s) => { const l = cache.get(s.id).links; return { ...s, src: s.loops ? l.wav : l.mp3 ?? l.wav }; }); // loops play from the WAV, which has no gap
  }
  const table = () => sb.from("studio_sounds");
  const find = async (id) => { if (!/^[0-9a-f-]{36}$/.test(id)) return; const r = good(await table().select("*").eq("id", id).maybeSingle()); return r ? row(r) : undefined; };
  const getSound = async (id) => { const s = await find(id); return s && (await withLinks([s]))[0]; };
  const all = async () => good(await table().select("*").order("created_at", { ascending: false }).limit(1000)).map(row);
  const upload = async (id, ext, bytes) => { good(await files().upload(at(id, ext), bytes, { contentType: MIME[ext], cacheControl: "31536000", upsert: true })); };
  const bytesOf = async (id, ext) => new Uint8Array(await good(await files().download(at(id, ext))).arrayBuffer());
  const pending = new Map();
  /** Makes the MP3 once and keeps it. */
  function mp3(id, wav, first = false) {
    if (first) { const i = local.findIndex((t) => t.data.mp3 === id); if (i > 0) local.unshift(...local.splice(i, 1)); }
    if (!pending.has(id)) pending.set(id, (async () => { const s = await find(id); if (!s) throw new BadRequest("That sound is not in the library."); if (s.mp3Bytes) return s.mp3Bytes; const { bytes } = await heavy({ task: "mp3", mp3: id, source: wav ?? await bytesOf(id, "wav") }, { first }), n = bytes.length; await upload(id, "mp3", bytes); const rows = good(await table().update({ mp3_bytes: n }).eq("id", id).select("id")); if (!rows.length) await files().remove([at(id, "mp3")]); return n; })().finally(() => pending.delete(id)));
    return pending.get(id);
  }
  async function addSound(id, q, x, title) {
    const { title: _t, takes: _n, parentId, ...rest } = q, parent = parentId && (await find(parentId)) ? parentId : null, wav = x.bytes;
    await upload(id, "wav", wav);
    try { good(await table().insert({ id, title: title.slice(0, 120), kind: q.kind, engine: q.engine, recipe: { ...rest, settings: x.settings, timings: x.timings }, seconds: x.seconds, loudness: Number.isFinite(x.loudness) ? x.loudness : null, peak: Number.isFinite(x.peak) ? x.peak : null, loops: !!q.loop, licence: q.engine === "builtin" ? LICENCES.builtin : LICENCES.ai, waveform: x.waveform, wav_bytes: wav.length, parent_id: parent })); }
    catch (e) { await files().remove([at(id, "wav")]).catch(() => {}); throw e; }
    mp3(id, wav).catch((e) => console.warn("mp3 not made yet:", e.message)); // made again when asked for
  }

  async function work(j, q, ctl) {
    const isAi = q.engine !== "builtin" && !q.edit, base = q.title || autoTitle(q), ids = [], takes = q.takes ?? 1, p = live.get(j.id);
    try {
      set(j, { status: "working" });
      for (let i = 0; i < takes; i++) {
        const sid = crypto.randomUUID(), one = { ...q, seed: q.seed != null ? q.seed + i : seedOf() }; let x; p.progress = { stage: "making", take: i + 1, takes };
        if (q.edit) x = await heavy({ task: "edit", source: await bytesOf(q.parentId, "wav"), edit: q.edit }, { first: true, signal: ctl.signal });
        else if (isAi) { const source = await makeAce(q.engine, one, { signal: ctl.signal, host: aiHost, onProgress: (v) => { p.progress = v; } }); p.progress = { stage: "finishing" }; x = await heavy({ task: "import", source, recipe: one }, { first: true, signal: ctl.signal }); }
        else x = await heavy({ task: "render", recipe: one }, { first: true, signal: ctl.signal });
        ctl.signal.throwIfAborted(); p.progress = { stage: "saving" }; await addSound(sid, one, x, takes > 1 ? `${base.slice(0, 110)} (take ${i + 1})` : base); ids.push(sid); set(j, { soundIds: [...ids] });
      }
      set(j, { status: "done" });
    } catch (e) { if (ctl.signal.aborted) set(j, { status: "stopped" }); else { console.warn("job failed:", e.detail ?? e.message); set(j, { status: "failed", error: jobError(e) }); } }
    finally { live.delete(j.id); }
  }
  async function pumpAi() { if (aiBusy) return; aiBusy = true; while (ais.length) await ais.shift()(); aiBusy = false; }
  function start(q) {
    if (jobs.filter((j) => ACTIVE.includes(j.status)).length >= 12) throw new BadRequest("Twelve sounds are already being made. Wait for one to finish or stop one.");
    const j = { id: crypto.randomUUID(), status: "waiting", request: q, error: null, soundIds: [], createdAt: new Date().toISOString() }, ctl = new AbortController(); live.set(j.id, { ctl, progress: { stage: "waiting" } }); jobs.unshift(j); saveJobs();
    const go = () => (ctl.signal.aborted ? (live.delete(j.id), Promise.resolve()) : work(j, q, ctl)); if (q.engine !== "builtin" && !q.edit) { ais.push(go); pumpAi(); } else go(); return showJob(j);
  }
  const missing = () => { throw new BadRequest("That sound is not in the library."); };

  async function api(path, method = "GET", body) {
    const u = new URL(path, "http://studio"), key = `${method} ${u.pathname}`; let m;
    if (key === "GET /api/status") { const xs = good(await table().select("wav_bytes,mp3_bytes").limit(1000)); return { cloud: true, engines: ENGINES, storage: { bytes: xs.reduce((n, x) => n + x.wav_bytes + (x.mp3_bytes ?? 0), 0), count: xs.length }, styles: Object.entries(STYLES).map(([id, s]) => ({ id, label: s.label })), instruments: leads, effects: EFFECTS, lyrics: LYRICS }; }
    if (key === "POST /api/understand") { const t = String(body.prompt ?? "").slice(0, 500); if (body.kind === "effect") return { effects: findEffects(t).slice(0, 4) }; const r = resolve({ prompt: t }); return { ...understand(t), plan: { style: STYLES[r.style].label, lead: r.lead, chords: r.chords, drums: r.drums, bpm: r.bpm ?? Math.round((r.bpmRange[0] + r.bpmRange[1]) / 2 * r.pace) } }; }
    if (key === "GET /api/jobs") return jobs.map(showJob);
    if (key === "POST /api/jobs") return start(cleanRequest(body, ENGINES));
    if ((m = /^\/api\/jobs\/([\w-]+)\/(cancel|retry)$/.exec(u.pathname))) {
      const j = jobs.find((x) => x.id === m[1]); if (!j) throw new BadRequest("Not found.");
      if (m[2] === "cancel") { const l = live.get(j.id); if (l) { l.ctl.abort(); set(j, { status: "stopped" }); } return showJob(j); }
      if (!["failed", "stopped"].includes(j.status)) throw new BadRequest("That one is not finished yet."); if (j.request.edit && !(await find(j.request.parentId))) throw new BadRequest("The original sound was deleted."); return start(j.request);
    }
    if (key === "GET /api/sounds") {
      const q = (u.searchParams.get("q") ?? "").toLowerCase(), kind = u.searchParams.get("kind"), fav = u.searchParams.get("favourite") === "1";
      return withLinks((await all()).filter((s) => (!q || [s.title, s.notes, s.recipe.prompt].some((t) => t?.toLowerCase().includes(q))) && (!kind || s.kind === kind) && (!fav || s.favourite)).slice(0, 500));
    }
    if ((m = /^\/api\/sounds\/([\w-]+)(?:\/(edit|handover))?$/.exec(u.pathname))) {
      const [, id, act] = m, s = (await find(id)) ?? missing();
      if (!act && method === "GET") return (await withLinks([s]))[0];
      if (!act && method === "PATCH") { good(await table().update(updateRequest(s, body)).eq("id", id)); return getSound(id); }
      if (!act && method === "DELETE") { await pending.get(id)?.catch(() => {}); good(await table().delete().eq("id", id)); cache.delete(id); good(await files().remove([at(id, "wav"), at(id, "mp3")])); return { ok: true }; }
      if (act === "edit") return start(editRequest(s, body));
      const ext = s.wavBytes <= TALLGROVE_MAX ? "wav" : "mp3", size = ext === "wav" ? s.wavBytes : await mp3(id, null, true);
      return { ext, size, fits: size <= TALLGROVE_MAX, loopGap: s.loops && ext === "mp3", fields: handoverFields(s), href: await fileLink(s, ext) };
    }
    throw new BadRequest("Not found.");
  }
  /** A private download link with a sensible file name. */
  async function fileLink(s, ext) { if (ext === "mp3") await mp3(s.id, null, true); return good(await files().createSignedUrl(at(s.id, ext), 3600, { download: `${slug(s.title)}.${ext}` })).signedUrl; }
  return { api, fileLink, active };
}
