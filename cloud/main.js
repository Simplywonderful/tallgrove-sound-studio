// Opens the online studio: sign in first, then the same pages as the local version.
import { createClient } from "@supabase/supabase-js";
import { h, field, setBackend, toast } from "../public/parts.js";
import { createCloudStudio } from "./studio.js";
const { url, key, aiHost } = STUDIO_CONFIG, main = document.getElementById("main"), nav = document.querySelector("nav");
const sb = createClient(url, key, { auth: { storageKey: "studio-session", detectSessionInUrl: false } });
let studio, opened = false;

function signIn(message) {
  nav.hidden = true; document.title = "Sign in · Tallgrove Sound Studio";
  const email = h("input", { type: "email", name: "email", autocomplete: "username", required: "" }), pass = h("input", { type: "password", name: "password", autocomplete: "current-password", required: "" }), err = h("p", { class: "error", role: "alert" }, message ?? ""), b = h("button", { class: "btn big", type: "submit" }, "Sign in");
  main.replaceChildren(h("form", { class: "stack signin", novalidate: "", onsubmit: async (e) => {
    e.preventDefault(); err.textContent = ""; if (!email.value.trim() || !pass.value) { err.textContent = "Enter your email and password."; (email.value.trim() ? pass : email).focus(); return; }
    b.disabled = true; b.textContent = "Signing in…"; const { data, error } = await sb.auth.signInWithPassword({ email: email.value.trim(), password: pass.value }); b.disabled = false; b.textContent = "Sign in";
    if (error) { err.textContent = error.status === 400 ? "That email or password is not right." : error.status === 429 ? "Too many tries. Wait a few minutes." : "Sign-in can't be reached. Check your internet connection and try again."; pass.focus(); return; }
    pass.value = ""; open(data.user);
  } }, h("h1", {}, "Sign in"), h("p", { class: "muted" }, "The studio is private. Accounts are made by its owner."), field("Email", email), field("Password", pass), err, h("div", {}, b)));
}
async function open(user) {
  const { data, error } = await sb.from("studio_members").select("user_id").maybeSingle();
  if (error) return signIn("Your library can't be reached. Check your internet connection and try again.");
  if (!data) { await sb.auth.signOut(); return signIn("This account is not allowed to use the studio."); }
  studio = createCloudStudio(sb, user, { aiHost, newWorker: () => new Worker("/worker.js", { type: "module" }) });
  setBackend(studio); nav.hidden = false;
  const out = h("button", { class: "btn quiet", type: "button", onclick: async () => { if (studio.active() && !confirm("A sound is still being made or saved. Sign out and lose it?")) return; leaving = true; await sb.auth.signOut({ scope: "local" }); location.reload(); } }, "Sign out"); nav.append(out);
  if (!opened) { opened = true; await import("../public/app.js"); }
}
let leaving = false;
// Sounds are made in this page, so closing it would lose them.
addEventListener("beforeunload", (e) => { if (!leaving && studio?.active()) e.preventDefault(); });
sb.auth.onAuthStateChange((event) => { if (event === "SIGNED_OUT" && opened && !leaving) toast("You have been signed out. Reload the page to sign in again."); });
const { data: { session } } = await sb.auth.getSession(); if (session) open(session.user); else signIn();
