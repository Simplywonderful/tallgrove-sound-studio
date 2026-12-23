// Minimal client for the public Gradio queue: join, then follow the event stream until the job is done.
export class EngineError extends Error { constructor(code, message, detail) { super(message); this.code = code; this.detail = detail; } }

export function explain(raw) {
  const s = String(raw ?? "");
  if (/quota/i.test(s)) return new EngineError("quota", "The free daily AI allowance is used up, or this needs a free Hugging Face token (see Help). The built-in composer has no limit.", s);
  if (/not fully initiali[sz]ed|RepositoryNotFound|worker error|50[0-9]/i.test(s)) return new EngineError("down", "The AI service is broken or restarting at its end. Your settings are kept: try again later, or use the built-in composer.", s);
  if (/queue.*full|too many|429/i.test(s)) return new EngineError("busy", "The free AI service is too busy to take this job. Try again later, or use the built-in composer.", s);
  return new EngineError("failed", "The AI service could not make this sound. Your settings are kept, so you can try again.", s);
}

/** Splits a server-sent event stream into its JSON messages. */
export async function* readMessages(body) {
  const dec = new TextDecoder(), rd = body.getReader(); let buf = ""; // a reader, because Safari cannot loop over a stream
  for (;;) {
    const { done, value } = await rd.read(); if (done) return;
    buf += dec.decode(value, { stream: true }).replace(/\r\n/g, "\n");
    let i; while ((i = buf.indexOf("\n\n")) >= 0) {
      const data = buf.slice(0, i).split("\n").filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trim()).join("\n"); buf = buf.slice(i + 2);
      if (data) try { yield JSON.parse(data); } catch { /* not JSON: ignore */ }
    }
  }
}

export async function runGradio(host, api, args, { token, signal, timeoutMs, onProgress = () => {} }) {
  const stop = AbortSignal.any([AbortSignal.timeout(timeoutMs), ...(signal ? [signal] : [])]), auth = token ? { authorization: `Bearer ${token}` } : {};
  const get = async (path, init = {}) => { const r = await fetch(host + path, { ...init, headers: { ...auth, ...init.headers }, signal: stop }); if (!r.ok) throw explain(`${r.status} ${(await r.text()).slice(0, 300)}`); return r; };
  try {
    const cfg = await (await get("/config")).json(), fn = cfg.dependencies?.find((d) => d.api_name === api), prefix = cfg.api_prefix ?? "";
    if (!fn) throw explain("503 the service has changed");
    const session_hash = crypto.randomUUID().replaceAll("-", "").slice(0, 12);
    await get(`${prefix}/queue/join`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ data: args, fn_index: fn.id, session_hash, event_data: null, trigger_id: null }) });
    const stream = await get(`${prefix}/queue/data?session_hash=${session_hash}`);
    for await (const m of readMessages(stream.body)) {
      if (m.msg === "estimation") onProgress({ stage: "queued", ahead: m.rank, waitSeconds: m.rank_eta == null ? null : Math.round(m.rank_eta) });
      else if (m.msg === "process_starts") onProgress({ stage: "making" });
      else if (m.msg === "queue_full") throw explain("queue is full");
      else if (m.msg === "process_completed") { if (!m.success || m.output?.error) throw explain(`${m.title ?? ""} ${m.output?.error ?? ""}`); return m.output.data; }
      else if (m.msg === "unexpected_error" || m.msg === "server_stopped") throw explain(`503 ${m.message ?? m.msg}`);
    }
    throw explain("the connection closed early");
  } catch (e) {
    if (e instanceof EngineError) throw e;
    if (signal?.aborted) throw new EngineError("stopped", "Stopped.");
    if (stop.aborted) throw new EngineError("timeout", "The AI service took too long. Try again later, or use the built-in composer.");
    throw new EngineError("offline", "The AI service can't be reached. Check your internet connection, or use the built-in composer, which works offline.", String(e.cause?.message ?? e.message));
  }
}

/** Reads a result that is either a data URL or a file on the same host. Files from anywhere else are refused. */
export async function readResult(host, out, { token, signal } = {}) {
  const MAX = 60 * 1024 * 1024, v = typeof out === "string" ? out : out?.url ?? out?.value?.url ?? null;
  if (typeof v !== "string") throw explain("no file in the result");
  if (v.startsWith("data:audio/")) { const b = Uint8Array.from(atob(v.slice(v.indexOf(",") + 1)), (c) => c.charCodeAt(0)); if (!b.length || b.length > MAX) throw explain("bad size"); return b; }
  if (new URL(v).origin !== new URL(host).origin) throw explain("unexpected address");
  const r = await fetch(v, { headers: token ? { authorization: `Bearer ${token}` } : {}, redirect: "error", signal: AbortSignal.any([AbortSignal.timeout(120_000), ...(signal ? [signal] : [])]) });
  if (!r.ok) throw explain(r.status);
  const b = new Uint8Array(await r.arrayBuffer()); if (!b.length || b.length > MAX) throw explain("bad size"); return b;
}
