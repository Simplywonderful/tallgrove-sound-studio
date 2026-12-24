// Copies the sounds saved on this PC into the online library. Nothing on the PC is changed or deleted.
// Run: node cloud/copy-from-pc.js "path/to/data"   (address and key come from .env.cloud; it asks for your sign-in)
// Safe to run again: sounds that are already online are left alone.
import { DatabaseSync } from "node:sqlite"; import { existsSync, readFileSync } from "node:fs"; import { createHash } from "node:crypto";
import { join } from "node:path"; import { pathToFileURL } from "node:url";
import { createClient } from "@supabase/supabase-js";
const BUCKET = "studio-sounds", MIME = { wav: "audio/wav", mp3: "audio/mpeg" }, hash = (b) => createHash("sha256").update(b).digest("hex");
const good = ({ data, error }) => { if (error) throw new Error(error.message); return data; };

export async function copySounds(sb, uid, dir, say = () => {}) {
  const db = new DatabaseSync(join(dir, "studio.db"), { readOnly: true }), sounds = db.prepare("select * from sounds order by created_at, rowid").all(); db.close();
  const files = sb.storage.from(BUCKET), table = () => sb.from("studio_sounds"), at = (id, ext) => `${uid}/${id}.${ext}`, disk = (id, ext) => join(dir, "audio", `${id}.${ext}`);
  const ids = async () => new Set(good(await table().select("id").limit(1000)).map((r) => r.id)), online = await ids(), out = { total: sounds.length, copied: [], already: [], failed: [] };
  for (const [i, s] of sounds.entries()) {
    const tag = `${i + 1}/${sounds.length} ${s.title}`; if (online.has(s.id)) { out.already.push(s.title); say(`${tag}: already online`); continue; }
    const sent = [];
    try {
      const size = {};
      for (const ext of ["wav", "mp3"]) {
        if (ext === "mp3" && !existsSync(disk(s.id, ext))) continue; // the online studio makes it when asked
        const b = readFileSync(disk(s.id, ext)); sent.push(at(s.id, ext)); good(await files.upload(at(s.id, ext), b, { contentType: MIME[ext], cacheControl: "31536000", upsert: true }));
        const back = Buffer.from(await good(await files.download(at(s.id, ext))).arrayBuffer()); if (hash(back) !== hash(b)) throw new Error("the online copy does not match the file on this PC"); size[ext] = b.length;
      }
      good(await table().insert({ id: s.id, title: s.title, kind: s.kind, engine: s.engine, recipe: JSON.parse(s.recipe), seconds: s.seconds, loudness: s.loudness, peak: s.peak, loops: !!s.loops, favourite: !!s.favourite, notes: s.notes, licence: s.licence, waveform: JSON.parse(s.waveform), wav_bytes: size.wav, mp3_bytes: size.mp3 ?? null, parent_id: online.has(s.parent_id) ? s.parent_id : null, created_at: s.created_at }));
      online.add(s.id); out.copied.push(s.title); say(`${tag}: copied`);
    } catch (e) { if (sent.length) await files.remove(sent).catch(() => {}); out.failed.push(s.title); say(`${tag}: NOT copied (${e.message})`); }
  }
  const now = await ids(); out.online = sounds.filter((s) => now.has(s.id)).length; return out;
}

/** Asks for one line. With hide, each character shows as a star. Typing, pasting and Backspace all work. */
export const ask = (label, { hide = false, input = process.stdin, output = process.stdout } = {}) => new Promise((ok) => {
  output.write(label); let text = ""; input.setRawMode?.(true); input.setEncoding("utf8"); input.resume();
  const end = () => { input.off("data", on); input.setRawMode?.(false); input.pause(); output.write("\n"); };
  const on = (chunk) => { for (const c of chunk.replace(/\x1b\[[\d;?]*[ -/]*[@-~]/g, "")) {
    if (c === "\r" || c === "\n") { end(); return ok(text); } if (c === "\x03") { end(); process.exit(1); }
    if (c === "\x7f" || c === "\b") { if (text) { text = [...text].slice(0, -1).join(""); output.write("\b \b"); } } else if (c >= " ") { text += c; output.write(hide ? "*" : c); }
  } };
  input.on("data", on);
});

async function main() {
  const stop = (m) => { console.error(m); process.exitCode = 1; }, dir = process.argv[2] ?? "data"; if (existsSync(".env.cloud")) process.loadEnvFile(".env.cloud");
  const { SUPABASE_URL: url, SUPABASE_PUBLISHABLE_KEY: key } = process.env; if (!url || !key) return stop("Set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY in .env.cloud first."); if (!existsSync(join(dir, "studio.db"))) return stop(`No sounds found in ${dir}`);
  console.log("\nSign in with your online studio account. To paste, right-click or press Ctrl+V.\n"); const sb = createClient(url, key, { auth: { persistSession: false } }); let data;
  for (let tries = 5; !data; tries--) { // asks again here, so nobody types a password at the command line by mistake
    const email = (await ask("Email: ")).trim(), password = await ask("Password (shown as stars): ", { hide: true }); let why = "Both are needed.";
    if (email && password) { const r = await sb.auth.signInWithPassword({ email, password }); if (!r.error) { data = r.data; break; } if (r.error.status !== 400) return stop(`Sign-in did not work: ${r.error.message}. Nothing was copied.`); why = "That email or password is not right."; }
    if (tries <= 1) return stop(`${why} Nothing was copied.`); console.log(`${why} Try again.\n`);
  }
  console.log("\nSigned in. Copying...\n");
  try {
    if (!good(await sb.from("studio_members").select("user_id").maybeSingle())) return stop("This account is not allowed to use the studio. Nothing was copied.");
    const r = await copySounds(sb, data.user.id, dir, console.log); console.log(`\n${r.online} of ${r.total} PC sounds are in the online library. Copied now: ${r.copied.length}. Already there: ${r.already.length}. Not copied: ${r.failed.length}.`);
    if (r.failed.length) stop("Run it again to retry the ones that were not copied.");
  } catch (e) { stop(`Stopped: ${e.message}. Run it again to carry on.`); } finally { await sb.auth.signOut({ scope: "local" }).catch(() => {}); }
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) await main();
