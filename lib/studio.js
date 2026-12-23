// The library and the job queue.
import { DatabaseSync } from "node:sqlite";
import { Worker } from "node:worker_threads";
import { mkdirSync, readFileSync, existsSync, rmSync, statSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { randomUUID, randomInt } from "node:crypto";
import { makeAce } from "./engines/ace.js";
import { TALLGROVE_MAX } from "./files.js";
import { BadRequest, LICENCES, UUID, cleanRequest, autoTitle, editRequest, updateRequest, handoverFields, jobError } from "./request.js";
export { BadRequest, cleanRequest };

export function createStudio(dir, { ai = makeAce } = {}) {
  const audio = join(dir, "audio"); mkdirSync(audio, { recursive: true });
  const db = new DatabaseSync(join(dir, "studio.db"));
  db.exec("pragma journal_mode=wal; pragma foreign_keys=on;"); db.exec(readFileSync(new URL("./schema.sql", import.meta.url), "utf8"));
  // Anything unfinished when the studio last closed can be tried again.
  db.prepare("update jobs set status='failed', error='The studio was closed before this finished.' where status in ('waiting','working')").run();
  for (const f of readdirSync(audio)) if (/\.(part|in)$/.test(f)) rmSync(join(audio, f), { force: true });
  const path = (id, ext) => join(audio, `${id}.${ext}`), live = new Map(), local = [], ais = []; let busy = false, aiBusy = false, closed = false;
  const row = (r) => r && { id: r.id, title: r.title, kind: r.kind, engine: r.engine, recipe: JSON.parse(r.recipe), seconds: r.seconds, loudness: r.loudness, peak: r.peak, loops: !!r.loops, favourite: !!r.favourite, notes: r.notes, licence: r.licence, waveform: JSON.parse(r.waveform), parentId: r.parent_id, createdAt: r.created_at };
  const jobRow = (r) => r && { id: r.id, status: r.status, request: JSON.parse(r.request), error: r.error, soundIds: JSON.parse(r.sound_ids), createdAt: r.created_at, progress: live.get(r.id)?.progress ?? null };
  const getSound = (id) => (UUID.test(id) ? row(db.prepare("select * from sounds where id=?").get(id)) : undefined), getJob = (id) => (UUID.test(id) ? jobRow(db.prepare("select * from jobs where id=?").get(id)) : undefined);
  const setJob = (id, status, error = null, ids = null) => db.prepare("update jobs set status=?, error=?, sound_ids=coalesce(?,sound_ids), updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') where id=?").run(status, error, ids && JSON.stringify(ids), id);

  // One heavy task at a time: this is a small computer. Things a person is waiting for go first.
  const heavy = (data, { first = false, signal } = {}) => new Promise((ok, no) => { const t = { data, ok, no, signal }; if (first) { const i = local.findIndex((x) => !x.first); t.first = true; local.splice(i < 0 ? local.length : i, 0, t); } else local.push(t); pump(); });
  function pump() {
    if (busy || closed || !local.length) return; const t = local.shift(); if (t.signal?.aborted) { t.no(new Error("stopped")); return pump(); }
    busy = true; const w = new Worker(new URL("./worker.js", import.meta.url), { workerData: t.data }); let done = false;
    const end = (f, v) => { if (done) return; done = true; busy = false; t.signal?.removeEventListener("abort", stop); w.terminate(); f(v); pump(); }, stop = () => end(t.no, new Error("stopped"));
    t.signal?.addEventListener("abort", stop); w.on("message", (m) => (m.ok ? end(t.ok, m) : end(t.no, new Error(m.error)))); w.on("error", (e) => end(t.no, e)); w.on("exit", () => end(t.no, new Error("The audio engine stopped early.")));
  }
  function addSound(id, q, x, title) {
    const recipe = { ...q, settings: x.settings, timings: x.timings }; delete recipe.title; delete recipe.takes; delete recipe.parentId;
    const parent = q.parentId && getSound(q.parentId) ? q.parentId : null;
    db.prepare("insert into sounds(id,title,kind,engine,recipe,seconds,loudness,peak,loops,licence,waveform,parent_id) values(?,?,?,?,?,?,?,?,?,?,?,?)").run(id, title.slice(0, 120), q.kind, q.engine, JSON.stringify(recipe), x.seconds, Number.isFinite(x.loudness) ? x.loudness : null, x.peak, q.loop ? 1 : 0, q.engine === "builtin" ? LICENCES.builtin : LICENCES.ai, JSON.stringify(x.waveform), parent);
    mp3(id).catch(() => {});
  }
  const encoding = new Map();
  /** Makes the MP3 once and keeps it. */
  function mp3(id, first = false) { const f = path(id, "mp3"); if (existsSync(f)) return Promise.resolve(f); if (first && encoding.has(id)) { const i = local.findIndex((t) => t.data.task === "mp3" && t.data.mp3 === f); if (i > 0) { const [t] = local.splice(i, 1); t.first = true; local.unshift(t); } } if (!encoding.has(id)) encoding.set(id, heavy({ task: "mp3", wav: path(id, "wav"), mp3: f }, { first }).then(() => f).finally(() => encoding.delete(id))); return encoding.get(id); }

  async function work(id, q, ctl) {
    const ids = [], isAi = q.engine !== "builtin" && !q.edit, base = q.title || (q.edit ? q.title : autoTitle(q));
    try {
      setJob(id, "working");
      for (let i = 0; i < (q.takes ?? 1); i++) {
        const sid = randomUUID(), one = { ...q, seed: q.seed != null ? q.seed + i : randomInt(1, 2147483000) }, p = live.get(id); let x; p.progress = { stage: "making", take: i + 1, takes: q.takes ?? 1 };
        if (q.edit) x = await heavy({ task: "edit", source: path(q.parentId, "wav"), wav: path(sid, "wav"), edit: q.edit }, { first: true, signal: ctl.signal });
        else if (isAi) {
          const b = await ai(q.engine, one, { signal: ctl.signal, onProgress: (v) => { p.progress = v; } }); writeFileSync(path(sid, "in"), b); p.progress = { stage: "finishing" };
          try { x = await heavy({ task: "import", source: path(sid, "in"), wav: path(sid, "wav"), recipe: one }, { first: true, signal: ctl.signal }); } finally { rmSync(path(sid, "in"), { force: true }); }
        } else x = await heavy({ task: "render", recipe: one, wav: path(sid, "wav") }, { first: true, signal: ctl.signal });
        ctl.signal.throwIfAborted(); addSound(sid, one, x, (q.takes ?? 1) > 1 ? `${base.slice(0, 110)} (take ${i + 1})` : base); ids.push(sid); setJob(id, "working", null, ids);
      }
      setJob(id, "done", null, ids);
    } catch (e) {
      if (closed) return;
      if (ctl.signal.aborted) setJob(id, "stopped", null, ids); else { if (e.detail || !e.code) console.error("job failed:", e.detail ?? e.message); setJob(id, "failed", jobError(e), ids); }
    } finally { live.delete(id); }
  }
  async function pumpAi() { if (aiBusy) return; aiBusy = true; while (ais.length && !closed) await ais.shift()(); aiBusy = false; }
  function start(q) {
    if (db.prepare("select count(*) n from jobs where status in ('waiting','working')").get().n >= 12) throw new BadRequest("Twelve sounds are already being made. Wait for one to finish or stop one.");
    const id = randomUUID(), ctl = new AbortController(); live.set(id, { ctl, progress: { stage: "waiting" } });
    db.prepare("insert into jobs(id,status,request) values(?,'waiting',?)").run(id, JSON.stringify(q));
    const go = () => (ctl.signal.aborted ? (live.delete(id), Promise.resolve()) : work(id, q, ctl));
    if (q.engine !== "builtin" && !q.edit) { ais.push(go); pumpAi(); } else go();
    return getJob(id);
  }
  return {
    path, getSound, getJob, mp3,
    make: (b) => start(cleanRequest(b)),
    edit(id, b) { const s = getSound(id); return s && start(editRequest(s, b)); },
    jobs: () => db.prepare("select * from jobs where status in ('waiting','working') or created_at > strftime('%Y-%m-%dT%H:%M:%fZ','now','-1 day') order by created_at desc, rowid desc limit 30").all().map(jobRow),
    cancel(id) { const j = getJob(id); if (!j) return; const l = live.get(id); if (l) { l.ctl.abort(); setJob(id, "stopped"); } return getJob(id); },
    retry(id) { const j = getJob(id); if (!j) return; if (!["failed", "stopped"].includes(j.status)) throw new BadRequest("That one is not finished yet."); if (j.request.edit && !getSound(j.request.parentId)) throw new BadRequest("The original sound was deleted."); return start(j.request); },
    sounds({ search = "", kind = "", favourite = false } = {}) {
      const like = `%${String(search).slice(0, 100).replace(/[\\%_]/g, "\\$&")}%`;
      return db.prepare("select * from sounds where (title like ? escape '\\' or notes like ? escape '\\' or json_extract(recipe,'$.prompt') like ? escape '\\') and (?='' or kind=?) and (?=0 or favourite=1) order by created_at desc, rowid desc limit 500").all(like, like, like, kind, kind, favourite ? 1 : 0).map(row);
    },
    update(id, b) { const s = getSound(id); if (!s) return; const v = updateRequest(s, b); db.prepare("update sounds set title=?, notes=?, favourite=? where id=?").run(v.title, v.notes, v.favourite ? 1 : 0, id); return getSound(id); },
    async remove(id) { if (!getSound(id)) return false; await encoding.get(id)?.catch(() => {}); db.prepare("delete from sounds where id=?").run(id); for (const e of ["wav", "mp3"]) rmSync(path(id, e), { force: true }); return true; },
    async handover(id) {
      const s = getSound(id); if (!s) return; const ext = statSync(path(id, "wav")).size <= TALLGROVE_MAX ? "wav" : "mp3"; if (ext === "mp3") await mp3(id, true);
      const size = statSync(path(id, ext)).size; return { ext, size, fits: size <= TALLGROVE_MAX, loopGap: s.loops && ext === "mp3", fields: handoverFields(s) };
    },
    storage() { let bytes = 0; for (const f of readdirSync(audio)) try { bytes += statSync(join(audio, f)).size; } catch { /* just removed */ } return { bytes, count: db.prepare("select count(*) n from sounds").get().n }; },
    close() { closed = true; for (const l of live.values()) l.ctl.abort(); db.close(); },
  };
}
