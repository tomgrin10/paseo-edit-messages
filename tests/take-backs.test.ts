import { mock, test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { TakeBacks } from "../server/take-backs.ts";
import type { Corrections } from "../server/corrections.ts";
import { UNDO_MS, type Correction } from "../shared/contract.ts";

const NOW = 1_000_000, flush = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };
const one = (over: Partial<Correction> = {}): Correction => ({ id: "c1", agentId: "a", of: ["m1"], kind: "take-back", state: "pending", at: 5, sentAt: 1, files: [], words: "Ignore it.", behavior: "queue", ...over });
function world(t: TestContext, send?: () => Promise<void>, list: Correction[] = []) {
  mock.timers.enable({ apis: ["setTimeout", "Date"], now: NOW }); t.after(() => mock.timers.reset());
  const sent: Correction[] = [], failed: string[] = [];
  const store = { list: () => list, save: async (c: Correction) => (list = [...list.filter((x) => x.id !== c.id), c]), remove: async (id: string) => (list = list.filter((x) => x.id !== id)) } as unknown as Corrections;
  const make = () => new TakeBacks(store, async (c) => { sent.push(c); await send?.(); }, (_c, why) => failed.push(why));
  return { make, sent, failed, list: () => list };
}
test("the agent is told once, after the Undo time by the host's clock", async (t) => {
  const w = world(t), b = w.make(); await b.hold(one());
  mock.timers.tick(UNDO_MS - 1); await flush(); assert.equal(w.sent.length, 0);
  mock.timers.tick(1); await flush(); assert.equal(w.sent.length, 1); assert.equal(w.sent[0].behavior, "queue");
  assert.equal(w.list()[0].state, "sent"); assert.equal(w.list()[0].words, undefined);
  mock.timers.tick(60_000); await flush(); assert.equal(w.sent.length, 1);
});
test("undone in time: the agent never hears of it", async (t) => {
  const w = world(t), b = w.make(); await b.hold(one()); assert.equal((await b.undo("c1")).undone, true);
  mock.timers.tick(60_000); await flush(); assert.equal(w.sent.length, 0); assert.equal(w.list().length, 0);
});
test("an undo while the agent is being told is too late, and says so", async (t) => {
  let done = () => {}; const w = world(t, () => new Promise((r) => { done = r; })), b = w.make(); await b.hold(one()); mock.timers.tick(UNDO_MS); await flush();
  assert.equal((await b.undo("c1")).undone, false); done(); await flush(); assert.equal(w.list()[0].state, "sent"); assert.equal((await b.undo("c1")).undone, false);
});
test("Paseo restarts during the Undo time: told at the next start, under the same id", async (t) => {
  const w = world(t), b = w.make(); await b.hold(one()); b.stop(); mock.timers.tick(60_000); await flush(); assert.equal(w.sent.length, 0);
  w.make().start(); mock.timers.tick(0); await flush(); assert.deepEqual(w.sent.map((c) => c.id), ["c1"]);
});
test("a restart with time left keeps the rest of the Undo time", async (t) => {
  const w = world(t), b = w.make(); await b.hold(one()); mock.timers.tick(2000); b.stop(); w.make().start(); mock.timers.tick(UNDO_MS - 2001); await flush(); assert.equal(w.sent.length, 0);
  mock.timers.tick(1); await flush(); assert.equal(w.sent.length, 1);
});
test("the agent can't be told: not taken back, and the reason goes to the app", async (t) => {
  const w = world(t, async () => { throw new Error("no such chat"); }), b = w.make(); await b.hold(one()); mock.timers.tick(UNDO_MS); await flush();
  assert.equal(w.list().length, 0); assert.deepEqual(w.failed, ["no such chat"]);
});
