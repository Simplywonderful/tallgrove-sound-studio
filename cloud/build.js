// Builds the online version into dist/. Needs SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY, from .env.cloud or the environment.
import { build } from "esbuild";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
if (existsSync(".env.cloud")) process.loadEnvFile(".env.cloud");
const out = process.env.STUDIO_OUT || "dist", url = process.env.SUPABASE_URL?.replace(/\/+$/, ""), key = process.env.SUPABASE_PUBLISHABLE_KEY, aiHost = (process.env.ACE_FREE_URL || "https://werecooking-ace-step-cpu.hf.space").replace(/\/+$/, "");
const stop = (m) => { console.error(m); process.exit(1); };
if (!url || !key) stop("Set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY in .env.cloud first. See cloud/README.md.");
const local = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(url); if (!local && !/^https:\/\/[\w.-]+$/.test(url)) stop("SUPABASE_URL should look like https://yourproject.supabase.co");
// Everything in dist/ is public, so a secret key must never get in.
let role; try { role = JSON.parse(atob(key.split(".")[1].replaceAll("-", "+").replaceAll("_", "/"))).role; } catch { /* a new-style key */ }
if (key.startsWith("sb_secret_") || (role && role !== "anon")) stop("That is a SECRET Supabase key. Use the publishable (or anon) key. Nothing was built.");
rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true });
const shared = { bundle: true, format: "esm", target: "es2022", minify: true, platform: "browser", legalComments: "linked", logLevel: "warning" };
await build({ ...shared, entryPoints: ["cloud/main.js"], outfile: `${out}/app.js`, define: { STUDIO_CONFIG: JSON.stringify({ url, key, aiHost }) } });
await build({ ...shared, entryPoints: ["cloud/worker.js"], outfile: `${out}/worker.js` });
for (const f of ["app.css", "tokens.css", "favicon.svg"]) cpSync(`public/${f}`, `${out}/${f}`);
writeFileSync(`${out}/index.html`, readFileSync("public/index.html", "utf8").replace('<meta name="viewport"', '<meta name="robots" content="noindex">\n<meta name="viewport"'));
const csp = ["default-src 'self'", "script-src 'self' 'wasm-unsafe-eval'", `connect-src 'self' ${url} ${aiHost}`, `media-src ${url}`, "img-src 'self' data:", "object-src 'none'", "frame-ancestors 'none'", "base-uri 'none'", "form-action 'none'"].join("; ");
writeFileSync(`${out}/_headers`, `/*\n  Content-Security-Policy: ${csp}\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: no-referrer\n  X-Frame-Options: DENY\n  Permissions-Policy: camera=(), microphone=(), geolocation=()\n${local ? "" : "  Strict-Transport-Security: max-age=31536000\n"}`);
console.log(`Built ${out}/ for ${url}`);
