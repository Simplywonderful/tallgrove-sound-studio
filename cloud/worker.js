// Makes the sound inside the browser, away from the page, so the page always responds.
import { heavy } from "../lib/heavy.js";
onmessage = async ({ data }) => { try { const r = await heavy(data); postMessage({ ok: true, ...r }, [r.bytes.buffer]); } catch (e) { postMessage({ ok: false, error: e.message }); } };
