// A stand-in for Supabase for tests. The database is real Postgres (PGlite) running the real migration,
// and every request runs as the signed-in person, so the privacy rules are tested, not imitated.
import http from "node:http";
import { readFileSync, readdirSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
const dir = new URL("../../supabase/migrations/", import.meta.url), id = (s) => { if (!/^\w+$/.test(s)) throw new Error(`bad name ${s}`); return `"${s}"`; };
export const USERS = { owner: { email: "owner@studio.test", password: "owner-test-pass", member: true }, second: { email: "second@studio.test", password: "second-test-pass", member: true }, parent: { email: "parent@studio.test", password: "parent-test-pass", member: false } };

export async function fakeSupabase(port = 0) {
  const db = new PGlite(), files = new Map(), links = new Map(), users = [], st = { full: false };
  await db.exec(`create role anon; create role authenticated; create schema auth; create schema storage;
    create table auth.users(id uuid primary key, email text);
    create function auth.uid() returns uuid language sql stable as $$ select (nullif(current_setting('request.jwt.claims', true), '')::json->>'sub')::uuid $$;
    create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects(bucket_id text references storage.buckets(id), name text, primary key(bucket_id, name)); alter table storage.objects enable row level security;
    create function storage.foldername(name text) returns text[] language sql immutable as $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
    grant usage on schema auth, storage, public to anon, authenticated; grant all on storage.objects to anon, authenticated;`);
  for (const f of readdirSync(dir).sort()) await db.exec(readFileSync(new URL(f, dir), "utf8"));
  for (const u of Object.values(USERS)) { const x = { id: randomUUID(), ...u }; users.push(x); await db.query("insert into auth.users values($1,$2)", [x.id, x.email]); if (x.member) await db.query("insert into studio_members(user_id) values($1)", [x.id]); }
  /** Runs one query as a person (or as nobody). */
  const as = (uid, sql, args = []) => db.transaction(async (t) => { await t.query("select set_config('request.jwt.claims', $1, true)", [uid ? JSON.stringify({ sub: uid }) : ""]); await t.exec(`set local role ${uid ? "authenticated" : "anon"}`); return t.query(sql, args); });
  const jwt = (u) => [{ alg: "none" }, { sub: u.id, role: "authenticated", exp: Math.floor(Date.now() / 1000) + 3600 }].map((x) => Buffer.from(JSON.stringify(x)).toString("base64url")).join(".") + ".x";
  const session = (u) => ({ access_token: jwt(u), token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: u.id, user: { id: u.id, email: u.email, aud: "authenticated", role: "authenticated", app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() } });
  const can = async (uid, bucket, name) => (await as(uid, "select 1 from storage.objects where bucket_id=$1 and name=$2", [bucket, name])).rows.length > 0;

  async function handle(q, r) {
    const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": q.headers["access-control-request-headers"] ?? "*", "access-control-allow-methods": "*", "access-control-expose-headers": "*" };
    const send = (code, body) => { r.writeHead(code, { ...cors, "content-type": "application/json" }); r.end(body === undefined ? "" : JSON.stringify(body)); };
    if (q.method === "OPTIONS") return send(200);
    const u = new URL(q.url, "http://x"), p = decodeURIComponent(u.pathname), xs = []; for await (const c of q) xs.push(c); const raw = Buffer.concat(xs), body = () => JSON.parse(raw.toString() || "{}");
    let uid = null; try { uid = JSON.parse(Buffer.from(q.headers.authorization.split(".")[1], "base64url")).sub; } catch { /* nobody */ } let m;
    try {
      if (p === "/auth/v1/token") { const b = body(), x = u.searchParams.get("grant_type") === "password" ? users.find((v) => v.email === b.email && v.password === b.password) : users.find((v) => v.id === b.refresh_token); return x ? send(200, session(x)) : send(400, { code: 400, error_code: "invalid_credentials", msg: "Invalid login credentials" }); }
      if (p === "/auth/v1/logout") return send(204);
      if ((m = /^\/rest\/v1\/(\w+)$/.exec(p))) {
        const args = [], where = [], add = (v) => `$${args.push(v)}`; const cols = (u.searchParams.get("select") ?? "*").split(",").map((c) => (c === "*" ? "*" : id(c))).join(","), t = `public.${id(m[1])}`, val = (v) => (v && typeof v === "object" ? JSON.stringify(v) : v);
        for (const [k, v] of u.searchParams) if (v.startsWith("eq.")) where.push(`${id(k)}=${add(v.slice(3))}`); const cond = () => (where.length ? ` where ${where.join(" and ")}` : ""); let sql;
        if (q.method === "GET") { const o = u.searchParams.get("order")?.split("."); sql = `select ${cols} from ${t}${cond()}${o ? ` order by ${id(o[0])} ${o[1] === "desc" ? "desc" : "asc"}` : ""} limit ${Number(u.searchParams.get("limit") ?? 1000)}`; }
        else if (q.method === "POST") { const b = body(), k = Object.keys(b); sql = `insert into ${t}(${k.map(id).join(",")}) values(${k.map((x) => add(val(b[x]))).join(",")})`; }
        else if (q.method === "PATCH") { const s = Object.entries(body()).map(([k, v]) => `${id(k)}=${add(val(v))}`).join(","); sql = `update ${t} set ${s}${cond()}`; }
        else sql = `delete from ${t}${cond()}`;
        const back = q.method === "GET" || /return=representation/.test(q.headers.prefer ?? ""); if (q.method !== "GET" && back) sql += ` returning ${cols}`;
        const { rows } = await as(uid, sql, args); return back ? send(200, rows) : send(204);
      }
      if ((m = /^\/storage\/v1\/object\/sign\/([\w-]+)\/(.+)$/.exec(p)) && q.method === "GET") {
        const l = links.get(u.searchParams.get("token")); if (!l || l.name !== m[2] || l.until < Date.now()) return send(400, { error: "InvalidJWT", message: "expired" });
        const f = files.get(m[2]), rg = /^bytes=(\d+)-(\d*)$/.exec(q.headers.range ?? ""), a = rg ? +rg[1] : 0, z = rg?.[2] ? Math.min(+rg[2], f.bytes.length - 1) : f.bytes.length - 1, dl = u.searchParams.get("download");
        r.writeHead(rg ? 206 : 200, { ...cors, "content-type": f.type, "accept-ranges": "bytes", "content-length": z - a + 1, ...(rg ? { "content-range": `bytes ${a}-${z}/${f.bytes.length}` } : {}), ...(dl ? { "content-disposition": `attachment; filename="${dl}"` } : {}) }); return r.end(f.bytes.subarray(a, z + 1));
      }
      if ((m = /^\/storage\/v1\/object\/sign\/([\w-]+)(?:\/(.+))?$/.exec(p))) {
        const b = body(), one = async (name) => { if (!(await can(uid, m[1], name))) return { path: name, error: "Object not found", signedURL: null }; const token = randomUUID(); links.set(token, { name, until: Date.now() + b.expiresIn * 1000 }); return { path: name, error: null, signedURL: `/object/sign/${m[1]}/${name}?token=${token}` }; };
        if (m[2]) { const x = await one(m[2]); return x.error ? send(400, { statusCode: "404", error: "not_found", message: x.error }) : send(200, x); } return send(200, await Promise.all(b.paths.map(one)));
      }
      if ((m = /^\/storage\/v1\/object\/(?:authenticated\/)?([\w-]+)\/(.+)$/.exec(p))) {
        if (q.method === "GET") { if (!(await can(uid, m[1], m[2]))) return send(400, { statusCode: "404", error: "not_found", message: "Object not found" }); const f = files.get(m[2]); r.writeHead(200, { ...cors, "content-type": f.type }); return r.end(f.bytes); }
        if (st.full) return send(400, { statusCode: "413", error: "Payload too large", message: "The object exceeded the maximum allowed size" });
        const b = (await db.query("select * from storage.buckets where id=$1", [m[1]])).rows[0], type = q.headers["content-type"]; if (raw.length > Number(b.file_size_limit)) return send(400, { statusCode: "413", error: "Payload too large", message: "The object exceeded the maximum allowed size" }); if (!b.allowed_mime_types.includes(type)) return send(400, { statusCode: "415", error: "invalid_mime_type", message: `mime type ${type} is not supported` });
        await as(uid, "insert into storage.objects values($1,$2) on conflict(bucket_id,name) do update set name=excluded.name", [m[1], m[2]]); files.set(m[2], { bytes: raw, type }); return send(200, { Id: randomUUID(), Key: `${m[1]}/${m[2]}` });
      }
      if ((m = /^\/storage\/v1\/object\/([\w-]+)$/.exec(p)) && q.method === "DELETE") { const gone = []; for (const n of body().prefixes) if ((await as(uid, "delete from storage.objects where bucket_id=$1 and name=$2 returning name", [m[1], n])).rows.length) { files.delete(n); gone.push({ name: n }); } return send(200, gone); }
      return send(404, { message: `not in the stand-in: ${q.method} ${p}` });
    } catch (e) { return send(/row-level security|permission denied/.test(e.message) ? 403 : 400, { code: e.code, message: e.message, error: e.message }); }
  }
  const s = http.createServer((q, r) => handle(q, r).catch((e) => { console.error(e); r.destroy(); })); await new Promise((ok) => s.listen(port, "127.0.0.1", ok));
  return { url: `http://127.0.0.1:${s.address().port}`, as, files, users, st, close: async () => { s.closeAllConnections(); s.close(); await db.close(); } };
}
