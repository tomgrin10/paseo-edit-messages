import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { there, type Chats } from "../server/chats.ts";
import { Corrections } from "../server/corrections.ts";
import type { Correction } from "../shared/contract.ts";

/** Paseo 0.23.0's answers to a plugin's client, seen on a real one. */
const answers = { normal: [{ agent: {} }, null], projectless: [null, null], deleted: [null, "Agent not found: deleted"], "not yours": [null, "Agent not yours is outside session scope"], offline: [null, "Connection closed"] } as const;
const paseo = (asked: string[] = []): Chats => ({ agents: { ref: (id) => { const [found, error] = answers[id as keyof typeof answers]; return {
  refresh: async () => found, timeline: { refetch: async () => { asked.push(id); if (error) throw new Error(error); return { entries: [] }; } } }; } } });

test("a chat in a workspace without a project is there, although Paseo answers null for it", async () => {
  const asked: string[] = []; assert.equal(await there(paseo(asked), "normal"), true); assert.deepEqual(asked, []);
  assert.equal(await there(paseo(asked), "projectless"), true);
  assert.equal(await there(paseo(), "deleted"), false); assert.equal(await there(paseo(), "not yours"), false);
});
test("couldn't ask is never 'gone'", async () => { await assert.rejects(there(paseo(), "offline"), /Connection closed/); });
test("the cleanup forgets only the chats Paseo surely no longer has", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "edit-messages-")); t.after(() => rm(dir, { recursive: true, force: true })); const file = join(dir, "corrections.json");
  const rows = ["normal", "projectless", "deleted", "offline"].map((agentId) => ({ id: `c-${agentId}`, agentId, of: ["m"], kind: "edit", state: "sent", at: 1, sentAt: 1, files: [] }));
  await writeFile(file, JSON.stringify({ version: 1, corrections: rows })); const store = new Corrections(file, (v) => v as Correction, () => {}); await store.load();
  await store.sweep(async (id) => !(await there(paseo(), id))); assert.deepEqual(store.list().map((c) => c.agentId), ["normal", "projectless", "offline"]);
});
