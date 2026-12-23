// Small building blocks shared by every page.
export function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) { if (v == null) continue; if (k.startsWith("on")) el.addEventListener(k.slice(2), v); else el.setAttribute(k, v); }
  el.append(...kids.flat().filter((x) => x != null && x !== false)); return el;
}
/** The online version answers requests in the page itself. Without it, they go to the studio's own server. */
let backend = null; export const setBackend = (b) => { backend = b; };
/** The address of a file to download. */
export async function fileLink(s, ext) {
  if (backend) return backend.fileLink(s, ext);
  const u = `/files/${s.id}.${ext}`, x = await fetch(u, { method: "HEAD" }); if (!x.ok) throw new Error("The file could not be made. Try again."); return `${u}?download`;
}
export async function api(path, method = "GET", body) {
  if (backend) return backend.api(path, method, body);
  let r; try { r = await fetch(path, { method, headers: body ? { "content-type": "application/json" } : {}, body: body ? JSON.stringify(body) : undefined }); } catch { throw new Error("The studio is not running. Start it again, then retry."); }
  const j = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(new Error(j.error ?? "Something went wrong. Try again."), { field: j.field }); return j;
}
let tt; export function toast(msg) { const t = document.getElementById("toast"); t.replaceChildren(h("p", {}, msg)); clearTimeout(tt); tt = setTimeout(() => t.replaceChildren(), 5000); }
export const time = (s) => { const n = Math.round(s); return n < 1 ? "under 1 sec" : `${Math.floor(n / 60)}:${String(n % 60).padStart(2, "0")}`; };
const PATHS = { play: "M7 4.5v15l12.5-7.5z", pause: "M6 5h4.5v14H6zM13.5 5H18v14h-4.5z", star: "M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1.1 5.9-5.3-2.9-5.3 2.9 1.1-5.9L3.5 9.7l5.9-.8z" };
export function icon(n) { const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"), p = document.createElementNS("http://www.w3.org/2000/svg", "path"); s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true"); p.setAttribute("d", PATHS[n]); s.append(p); return s; }
let uid = 0;
export function field(label, input, { hint, error, after } = {}) {
  const id = `f${++uid}`, ids = []; input.id = id; const box = h("div", { class: "field" }, h("label", { for: id }, label, after ? " " : null, after));
  if (hint) { box.append(h("p", { class: "small muted", id: `${id}h` }, hint)); ids.push(`${id}h`); } box.append(input);
  if (error) { box.append(h("p", { class: "small error", id: `${id}e`, role: "alert" }, error)); ids.push(`${id}e`); input.setAttribute("aria-invalid", "true"); } if (ids.length) input.setAttribute("aria-describedby", ids.join(" ")); return box;
}
export const seg = (legend, name, opts, value, onpick, hide) => h("fieldset", { class: "seg" }, h("legend", { class: hide ? "sr" : null }, legend), h("div", { class: "opts" }, ...opts.map(([v, t, off]) => { const i = h("input", { type: "radio", name, value: v, disabled: off ? "" : null, onchange: () => onpick(v) }); i.checked = v === value; return h("label", {}, i, h("span", {}, off ? `${t} (needs setup)` : t)); })));
export function confirmBox(title, body, yes) { return new Promise((ok) => { const d = h("dialog", { "aria-labelledby": "dlg" }, h("div", { class: "stack" }, h("h2", { id: "dlg" }, title), h("p", {}, body), h("div", { class: "row" }, h("button", { class: "btn danger", type: "button", onclick: () => d.close("yes") }, yes), h("button", { class: "btn secondary", type: "button", autofocus: "", onclick: () => d.close() }, "Keep it")))); const from = document.activeElement; d.addEventListener("close", () => { d.remove(); from?.focus?.(); ok(d.returnValue === "yes"); }); document.body.append(d); d.showModal(); }); }

/** One audio element for the whole studio, so two sounds never play at once. */
export const player = (() => {
  const a = new Audio(); let cur = null, raf; const subs = new Set(), tell = () => subs.forEach((f) => f()); a.preload = "auto";
  const tick = () => { tell(); if (!a.paused) raf = requestAnimationFrame(tick); };
  for (const e of ["play", "pause", "ended", "seeked", "loadedmetadata"]) a.addEventListener(e, () => { cancelAnimationFrame(raf); tick(); }); a.addEventListener("error", () => { if (cur) toast("That sound could not be played."); });
  const load = (s) => { if (cur !== s.id) { cur = s.id; a.src = s.src ?? `/files/${s.id}.wav`; a.loop = s.loops; } }, start = () => a.play().catch((e) => { if (e.name !== "AbortError") toast("That sound could not be played."); });
  const at = (s) => (cur === s.id ? a.currentTime : 0), on = (s) => cur === s.id && !a.paused, sub = (el, f) => { const g = () => { if (g.seen && !el.isConnected) subs.delete(g); else { g.seen ||= el.isConnected; f(); } }; subs.add(g); f(); };
  return { at, on, sub, stop() { a.pause(); cur = null; a.removeAttribute("src"); }, seek(s, t) { load(s); const go = () => { a.currentTime = Math.max(0, Math.min(s.seconds - 0.01, t)); tell(); }; if (a.readyState) go(); else a.addEventListener("loadedmetadata", go, { once: true }); },
    button(s, xl) { const b = h("button", { class: `play${xl ? " xl" : ""}`, type: "button", onclick: () => { if (on(s)) a.pause(); else { load(s); start(); } } }); let was; sub(b, () => { const v = on(s); if (v === was) return; was = v; b.replaceChildren(icon(v ? "pause" : "play")); b.setAttribute("aria-label", `${v ? "Pause" : "Play"} ${s.title}`); }); return b; },
    clock(s) { const c = h("p", { class: "muted" }); sub(c, () => { const t = `${time(at(s) < 0.5 ? 0.5 : at(s))} of ${time(s.seconds)}`.replace("under 1 sec of", "0:00 of"); const v = at(s) < 0.5 ? `0:00 of ${time(s.seconds)}` : t; if (c.textContent !== v) c.textContent = v; }); return c; },
    onTime(s, f) { const g = () => f(on(s) || at(s) ? at(s) : -1); subs.add(g); return () => subs.delete(g); } };
})();

/** The waveform, drawn as blades of grass that turn green as the sound plays. */
export function grass(s, xl) {
  const c = document.createElement("canvas"), box = h("div", { class: `grass${xl ? " xl" : ""}`, role: "slider", tabindex: "0", "aria-label": `Position in ${s.title}`, "aria-valuemin": "0", "aria-valuemax": s.seconds.toFixed(1) }, c), css = getComputedStyle(document.documentElement), played = css.getPropertyValue("--accent").trim(), idle = css.getPropertyValue("--border-input").trim(); let last = "", spoken = -1;
  function draw() {
    const w = box.clientWidth, ht = box.clientHeight; if (!w) return; const t = player.at(s), k = devicePixelRatio || 1, gap = xl ? 7 : 5, n = Math.max(8, Math.floor(w / gap)), upto = Math.floor((t / s.seconds) * n + (t ? 0.5 : 0)), key = `${w}/${ht}/${k}/${upto}`;
    if (Math.round(t) !== spoken) { spoken = Math.round(t); box.setAttribute("aria-valuenow", t.toFixed(1)); box.setAttribute("aria-valuetext", `${spoken} of ${Math.round(s.seconds)} seconds`); }
    if (key === last) return; last = key; if (c.width !== Math.round(w * k)) c.width = Math.round(w * k); if (c.height !== Math.round(ht * k)) c.height = Math.round(ht * k); const g = c.getContext("2d"); g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, w, ht); const sw = w / n;
    for (let i = 0; i < n; i++) { const a = Math.floor(i / n * 200), z = Math.max(a + 1, Math.floor((i + 1) / n * 200)), v = Math.max(...s.waveform.slice(a, z), 0.04), top = ht - 2 - v * (ht - 6), x = i * sw + sw / 2, lean = Math.sin(i * 1.7) * sw * 0.7 * v, b = sw * 0.34; g.fillStyle = i < upto ? played : idle; g.beginPath(); g.moveTo(x - b, ht); g.quadraticCurveTo(x - b * 0.7, ht - (ht - top) * 0.55, x + lean, top); g.quadraticCurveTo(x + b * 0.9, ht - (ht - top) * 0.5, x + b, ht); g.fill(); }
  }
  const to = (e) => { const r = box.getBoundingClientRect(); player.seek(s, Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * s.seconds); }; box.addEventListener("pointerdown", (e) => { if (e.button) return; box.setPointerCapture(e.pointerId); to(e); }); box.addEventListener("pointermove", (e) => { if (e.buttons & 1 && box.hasPointerCapture(e.pointerId)) to(e); });
  box.addEventListener("keydown", (e) => { const d = { ArrowRight: 2, ArrowUp: 2, ArrowLeft: -2, ArrowDown: -2, PageUp: 10, PageDown: -10 }[e.key]; if (d) player.seek(s, player.at(s) + d); else if (e.key === "Home") player.seek(s, 0); else if (e.key === "End") player.seek(s, s.seconds); else return; e.preventDefault(); });
  player.sub(box, draw); new ResizeObserver(draw).observe(box); return box;
}
