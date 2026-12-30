// A message that waits in Paseo's queue is never nowhere, wherever the connection is cut.
import { mock, test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { Actions, type Host, type QueueItem } from "../client/actions.ts";
import { Store } from "../client/store.ts";
import { UNDO_MS } from "../shared/contract.ts";

const T0 = new Date(2026, 11, 29, 10, 40).getTime(), OLD = "Deploy the build to staging and test it", NEW = "Deploy the build to production and test it", flush = async () => { for (let i = 0; i < 60; i++) await Promise.resolve(); };
const files = [{ type: "text", text: "notes" }], full = { attachments: files, providerSwitch: { provider: "p", model: "m" } };

/** Paseo's queue as it is: adds at the end, takes one id once, hands out in order. `cut(call, n)`: "before" = the call never arrives, "after" = it does and its answer is lost. */
function world(t: TestContext) {
  mock.timers.enable({ apis: ["setTimeout", "Date"], now: T0 + 60_000 }); t.after(() => mock.timers.reset());
  const queue: (QueueItem & { options?: any })[] = [], got: { id: string; text: string }[] = [], seen = new Set<string>(), corrections: string[] = [], cuts: Record<string, ("before" | "after" | null)[]> = {}; let every: (() => void) | null = null; let calls = 0;
  const wire = async <T>(name: string, work: () => T): Promise<T> => { calls++; const how = cuts[name]?.shift(); if (how === "before") throw new Error("Connection closed"); const answer = work(); every?.(); if (how === "after") throw new Error("Connection closed"); return answer; };
  const host: Host = {
    send: (_a, text, o) => wire("send", () => { if (seen.has(o.messageId)) return; seen.add(o.messageId); if (o.activeTurnBehavior !== "queue") { corrections.push(text); return; } queue.push({ id: o.messageId, text, enqueuedAt: new Date().toISOString(), sender: { kind: "user" }, state: "queued", attachments: o.attachments, providerSwitch: o.providerSwitch as never }); }),
    queue: () => wire("queue", () => [...queue]),
    withdraw: (_a, id) => wire("withdraw", () => { const i = queue.findIndex((q) => q.id === id); return i < 0 ? null : queue.splice(i, 1)[0]; }),
    tail: () => wire("tail", () => got.map((g) => ({ timestamp: new Date(T0).toISOString(), item: { type: "user_message", author: { accountId: "me" }, text: g.text, clientMessageId: g.id, messageId: `p-${g.id}` } }))),
    save: async (c) => [c], hold: async (c) => [c], undo: async () => ({ undone: true, corrections: [] }), behavior: () => "steer", me: async () => ({ accountId: "me", alone: true }), cardWords: () => null,
  };
  queue.push({ id: "msg_1_q", text: OLD, enqueuedAt: new Date(T0).toISOString(), sender: { kind: "user" }, state: "queued", ...full });
  const store = new Store(), actions = new Actions(store, host);
  return { queue, got, corrections, cuts, store, actions, calls: () => calls, texts: () => queue.map((q) => q.text), deliver: () => { const q = queue.shift(); if (q) got.push({ id: q.id, text: q.text }); }, after: (fn: (() => void) | null) => { every = fn; } };
}
const whole = (q: QueueItem) => { assert.deepEqual(q.attachments, files); assert.equal(q.providerSwitch?.provider, "p"); };

test("changing: the new one is in before the old one is out", async (t) => {
  const w = world(t), m = (await w.actions.last("a"))!; let least = 9; w.after(() => { least = Math.min(least, w.queue.length); });
  await w.actions.edit(m, NEW); assert.deepEqual(w.texts(), [NEW]); whole(w.queue[0]); assert.equal(least, 1);
});
for (const call of ["queue", "send", "withdraw"]) for (const how of ["before", "after"] as const)
  test(`changing: cut ${how} "${call}": nothing is lost, and Save again finishes it once, files and all`, async (t) => {
    const w = world(t), m = (await w.actions.last("a"))!; w.cuts[call] = [how];
    await assert.rejects(w.actions.edit(m, NEW), /Connection closed/); assert.ok(w.queue.length >= 1); w.queue.forEach(whole);
    await w.actions.edit(m, NEW); assert.deepEqual(w.texts(), [NEW]); whole(w.queue[0]); assert.deepEqual(w.corrections, []);
  });
test("changing: another text at the second try, also from /edit-last, leaves only that one", async (t) => {
  for (const again of [false, true]) await t.test(String(again), async (t) => {
    const w = world(t), m = (await w.actions.last("a"))!; w.cuts.withdraw = ["before"]; await assert.rejects(w.actions.edit(m, NEW), /old one may still be there too/); assert.deepEqual(w.texts(), [OLD, NEW]);
    await w.actions.edit(again ? (await w.actions.last("a"))! : m, "Deploy nothing today"); assert.deepEqual(w.texts(), ["Deploy nothing today"]); whole(w.queue[0]);
  });
});
test("changing: the old one goes to the agent in between: the new one comes out and a correction follows", async (t) => {
  const w = world(t), m = (await w.actions.last("a"))!; w.after(() => { if (w.queue.length === 2) w.deliver(); });
  await w.actions.edit(m, NEW); assert.deepEqual(w.texts(), []); assert.equal(w.corrections.length, 1); assert.match(w.corrections[0], /I wrote "staging", I meant "production"/);
});
test("changing: both went out before Save was pressed again: no correction for a text the agent has", async (t) => {
  const w = world(t), m = (await w.actions.last("a"))!; w.cuts.withdraw = ["before"]; await assert.rejects(w.actions.edit(m, NEW)); w.deliver(); w.deliver();
  await w.actions.edit(m, NEW); assert.deepEqual(w.corrections, []); assert.deepEqual(w.texts(), []);
});
test("undo of a taken-back one: the line stays until it is really back, and brings it back once", async (t) => {
  for (const how of ["before", "after"] as const) await t.test(how, async (t) => {
    const w = world(t); await w.actions.runOnLast("a", "take-back"); assert.deepEqual(w.texts(), []); w.cuts.send = [how, how];
    w.store.offers[0].undo!(); await flush(); assert.match(w.store.problem!.text, /couldn't be put back/); assert.match(w.store.offers[0].label, /isn't back yet/);
    mock.timers.tick(UNDO_MS * 100); assert.equal(w.store.offers.length, 1);
    w.store.offers[0].undo!(); await flush(); if (how === "before") { assert.equal(w.store.offers.length, 1); w.store.offers[0].undo!(); await flush(); }
    assert.deepEqual(w.texts(), [OLD]); whole(w.queue[0]); assert.deepEqual(w.store.offers, []);
  });
});
test("the answer to a take-back is lost: Undo stays, and never makes two", async (t) => {
  for (const how of ["before", "after"] as const) await t.test(how, async (t) => {
    const w = world(t); w.cuts.withdraw = [how]; await w.actions.runOnLast("a", "take-back"); mock.timers.tick(UNDO_MS * 100);
    assert.match(w.store.offers[0].label, /may be taken back/); w.store.offers[0].undo!(); await flush(); assert.deepEqual(w.texts(), [OLD]); whole(w.queue[0]); assert.deepEqual(w.store.offers, []);
  });
});
test("two Undo lines at once: the second doesn't push out the first", async (t) => {
  const w = world(t); await w.actions.runOnLast("a", "take-back"); w.cuts.send = ["before"]; w.store.offers[0].undo!(); await flush();
  w.queue.push({ id: "msg_1_z", text: "Another", enqueuedAt: new Date(T0).toISOString(), sender: { kind: "user" }, state: "queued" }); await w.actions.runOnLast("a", "take-back");
  assert.equal(w.store.offers.length, 2); for (const o of [...w.store.offers]) { o.undo!(); await flush(); } assert.deepEqual(w.texts().sort(), ["Another", OLD].sort());
});
test("an Undo that isn't used goes away after its time, and pressing twice sends once", async (t) => {
  const w = world(t); await w.actions.runOnLast("a", "take-back"); const undo = w.store.offers[0].undo!; undo(); undo(); await flush(); assert.deepEqual(w.texts(), [OLD]);
  await w.actions.runOnLast("a", "take-back"); mock.timers.tick(UNDO_MS); assert.deepEqual(w.store.offers, []);
});
