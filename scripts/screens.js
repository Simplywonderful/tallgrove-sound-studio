// Saves a picture of every screen from the running studio to replica/clone-screens.
import { chromium } from "@playwright/test";
const base = process.argv[2] ?? "http://localhost:4310", b = await chromium.launch(), all = await (await fetch(`${base}/api/sounds`)).json(), s = all.find((x) => x.kind === "song") ?? all[0];
for (const [size, width, height] of [["desktop", 1440, 900], ["phone", 390, 844]]) { const p = await b.newPage({ viewport: { width, height } }); for (const [id, path] of [["S01-create", "create"], ["S03-library", "library"], ...(s ? [["S04-sound", `sound/${s.id}`]] : []), ["S05-help", "help"]]) { await p.goto(`${base}/#/${path}`); await p.locator("h1").waitFor(); await p.waitForTimeout(700); await p.screenshot({ path: `replica/clone-screens/${id}-${size}.png`, fullPage: true }); } await p.close(); }
await b.close();
