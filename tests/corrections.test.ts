import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Corrections } from "../server/corrections.ts";
import { correctionSchema, type Correction } from "../shared/contract.ts";

const parse = (v: unknown) => { const r = correctionSchema.safeParse(v); return r.success ? r.data : null; };
const one = (id: string, agentId = "a1"): Correction => ({ id, agentId, of: [`m-${id}`], kind: "edit", state: "sent", at: 1, sentAt: 1, text: "new", files: [] });
async function place(run: (path: string, dir: string) => Promise<void>) { const dir = await mkdtemp(join(tmpdir(), "edit-messages-")); try { await run(join(dir, "data", "corrections.json"), dir); } finally { await rm(dir, { recursive: true }); } }

test("what was saved is there after a restart, readable by the owner only", () => place(async (path) => {
  const a = new Corrections(path, parse, () => {}); await a.load();
  await Promise.all([a.save(one("1")), a.save(one("2")), a.remove("1")]);
  const b = new Corrections(path, parse, () => {}); await b.load();
  assert.deepEqual(b.list().map((c) => c.id), ["2"]);
  assert.equal((await stat(path)).mode & 0o777, 0o600);
  assert.deepEqual(await readdir(join(path, "..")), ["corrections.json"]);
}));
test("nothing corrected, nothing written", () => place(async (path, dir) => {
  const a = new Corrections(path, parse, () => {}); await a.load(); await a.sweep(async () => true); await a.remove("x");
  assert.deepEqual(await readdir(dir), []);
}));
test("a broken file is kept aside, not overwritten", () => place(async (path, dir) => {
  const at = join(dir, "c.json"), said: string[] = []; await writeFile(at, "{half");
  const a = new Corrections(at, parse, (l) => said.push(l)); await a.load(); await a.save(one("1"));
  const aside = (await readdir(dir)).find((f) => f.includes("unreadable"))!;
  assert.equal(await readFile(join(dir, aside), "utf8"), "{half"); assert.equal(said.length, 1);
}));
test("cleaning up forgets only chats that are surely gone", () => place(async (path) => {
  const a = new Corrections(path, parse, () => {}); await a.load();
  await a.save(one("1", "gone")); await a.save(one("2", "here")); await a.save(one("3", "unsure"));
  await a.sweep(async (id) => { if (id === "unsure") throw new Error("not connected"); return id === "gone"; });
  assert.deepEqual(a.list().map((c) => c.agentId), ["here", "unsure"]);
}));
test("a failed write changes nothing and tells the caller", () => place(async (_path, dir) => {
  await writeFile(join(dir, "file"), ""); const a = new Corrections(join(dir, "file", "c.json"), parse, () => {});
  await assert.rejects(a.save(one("1"))); assert.deepEqual(a.list(), []);
}));
