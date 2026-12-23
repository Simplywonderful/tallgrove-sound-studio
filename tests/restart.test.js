import test from "node:test"; import assert from "node:assert/strict"; import { fakeAi, startStudio } from "./helpers.js";
test("closing mid-job keeps the library and lets the job be retried", async () => {
  const ai = await fakeAi(); ai.st.mode = "hang"; const env = { ACE_FREE_URL: ai.url }; let s = await startStudio(4392, env);
  const e = await s.done((await s.call("/api/jobs", "POST", { kind: "effect", effect: "pop", takes: 1 })).body.id); const j = (await s.call("/api/jobs", "POST", { kind: "song", engine: "ai-free", lyrics: "la la la", seconds: 10 })).body;
  await s.stop(false); s = await startStudio(4392, env, s.dir); const now = (await s.call("/api/jobs")).body.find((x) => x.id === j.id); assert.equal(now.status, "failed"); assert.match(now.error, /closed before/); assert.equal((await s.call(`/api/sounds/${e.soundIds[0]}`)).status, 200);
  ai.st.mode = "ok"; assert.equal((await s.done((await s.call(`/api/jobs/${j.id}/retry`, "POST", {})).body.id)).status, "done"); await s.stop(); ai.close();
});
