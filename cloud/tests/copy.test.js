import test from "node:test"; import assert from "node:assert/strict"; import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readdirSync } from "node:fs"; import { tmpdir } from "node:os"; import { join } from "node:path"; import { randomUUID } from "node:crypto"; import { DatabaseSync } from "node:sqlite";
import { createClient } from "@supabase/supabase-js"; import { fakeSupabase, USERS } from "./fake-supabase.js"; import { PassThrough } from "node:stream"; import { ask, copySounds } from "../copy-from-pc.js";
test("PC sounds are copied whole, once, and a broken one is reported and can be retried", async () => {
  const dir = mkdtempSync(join(tmpdir(), "studio-copy-")), s = await fakeSupabase(); mkdirSync(join(dir, "audio"));
  try {
    const db = new DatabaseSync(join(dir, "studio.db")), a = randomUUID(), b = randomUUID(), c = randomUUID();
    db.exec("create table sounds(id text, title text, kind text, engine text, recipe text, seconds real, loudness real, peak real, loops integer, favourite integer, notes text, licence text, waveform text, parent_id text, created_at text)");
    const add = (id, title, parent, at) => db.prepare("insert into sounds values(?,?,'song','ai-free',?,2.5,-18,-3,1,1,'my note','AI made','[0.1,0.9]',?,?)").run(id, title, JSON.stringify({ kind: "song", prompt: "calm" }), parent, at);
    add(b, "Trimmed", a, "2026-12-23T11:00:00.000Z"); add(a, "First", null, "2026-12-23T10:00:00.000Z"); add(c, "File missing", null, "2026-12-23T12:00:00.000Z"); db.close();
    const put = (id, ext, n) => writeFileSync(join(dir, "audio", `${id}.${ext}`), Buffer.alloc(n, id)); put(a, "wav", 5000); put(a, "mp3", 700); put(b, "wav", 3000);
    const sb = createClient(s.url, "sb_publishable_test", { auth: { persistSession: false } }), { email, password } = USERS.owner, { data } = await sb.auth.signInWithPassword({ email, password }), uid = data.user.id;
    let r = await copySounds(sb, uid, dir); assert.deepEqual([r.copied, r.failed, r.online], [["First", "Trimmed"], ["File missing"], 2]); assert.equal(s.files.size, 3);
    const { data: rows } = await sb.from("studio_sounds").select("*"), x = rows.find((v) => v.id === b), y = rows.find((v) => v.id === a);
    assert.equal(x.parent_id, a); assert.deepEqual([x.owner, x.favourite, x.loops, x.notes, x.mp3_bytes, x.recipe.prompt, x.waveform], [uid, true, true, "my note", null, "calm", [0.1, 0.9]]); assert.equal(new Date(x.created_at).toISOString(), "2026-12-23T11:00:00.000Z"); assert.deepEqual([Number(y.wav_bytes), Number(y.mp3_bytes)], [5000, 700]);
    await sb.from("studio_sounds").update({ title: "Renamed online" }).eq("id", a); put(c, "wav", 100); r = await copySounds(sb, uid, dir); assert.deepEqual([r.copied, r.already.length, r.online], [["File missing"], 2, 3]);
    assert.equal((await sb.from("studio_sounds").select("title").eq("id", a)).data[0].title, "Renamed online"); assert.equal(readdirSync(join(dir, "audio")).length, 4);
  } finally { await s.close(); rmSync(dir, { recursive: true, force: true }); }
});
test("the password shows as stars; typing, pasting and Backspace work", async () => {
  const input = new PassThrough(), output = new PassThrough(); let seen = ""; output.on("data", (c) => { seen += c; }); const tick = () => new Promise((r) => setImmediate(r));
  const p = ask("Password: ", { hide: true, input, output }); for (const c of ["a", "b", "x", "\x7f", "\x1b[200~c#D*9!\x1b[201~", "\r"]) { input.write(c); await tick(); }
  assert.equal(await p, "abc#D*9!"); await tick(); assert.doesNotMatch(seen.slice(10), /[abcD9#!]/); assert.match(seen, /^Password: \*\*\*/);
});
