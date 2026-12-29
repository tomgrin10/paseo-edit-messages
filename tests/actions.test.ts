import { mock, test } from "node:test";
import assert from "node:assert/strict";
import { Actions, UNDO_MS, type Host, type QueueItem } from "../client/actions.ts";
import { Store, type Message } from "../client/store.ts";
import type { Correction } from "../shared/contract.ts";

const T0 = new Date(2026, 11, 29, 10, 40).getTime();
const msg = (over: Partial<Message> = {}): Message => ({ agentId: "a", ids: ["m1"], text: "Deploy the build to staging and test it", sentAt: T0, files: [], ...over });
const flush = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };

/** One host, any number of apps on it. */
function world(over: Partial<Host> = {}) {
  let saved: Correction[] = []; const sent: { text: string; id: string; how: string; options: any }[] = [], queue: QueueItem[] = [], tail: any[] = [], apps: Actions[] = [];
  const push = () => { for (const a of apps) a.received(saved); return saved; };
  const host: Host = {
    send: async (_a, text, o) => { if (!sent.some((s) => s.id === o.messageId)) sent.push({ text, id: o.messageId, how: o.activeTurnBehavior, options: o }); },
    tail: async () => tail, queue: async () => queue,
    withdraw: async (_a, id) => { const i = queue.findIndex((q) => q.id === id); return i < 0 ? null : queue.splice(i, 1)[0]; },
    save: async (c) => { saved = [...saved.filter((s) => s.id !== c.id), c]; return push(); },
    remove: async (id) => { saved = saved.filter((s) => s.id !== id); return push(); },
    behavior: () => "steer", ...over,
  };
  const app = () => { const store = new Store(), actions = new Actions(store, host); apps.push(actions); actions.received(saved); return { store, actions, close() { actions.stop(); apps.splice(apps.indexOf(actions), 1); } }; };
  return { app, sent, queue, tail, saved: () => saved };
}
const clock = (t: { after(fn: () => void): void }) => { mock.timers.enable({ apis: ["setTimeout", "Date"], now: T0 + 60_000 }); t.after(() => mock.timers.reset()); };
const queued = (id: string, text: string, over: Partial<QueueItem> = {}): QueueItem => ({ id, text, enqueuedAt: new Date(T0).toISOString(), sender: { kind: "user" }, state: "queued", ...over });

test("an edit is sent like a normal message, marked, and saved", async (t) => {
  clock(t); const w = world(), { store, actions } = w.app();
  await actions.edit(msg(), "Deploy the build to production and test it");
  assert.equal(w.sent.length, 1); assert.equal(w.sent[0].how, "steer"); assert.match(w.sent[0].text, /I wrote "staging", I meant "production"/);
  assert.equal(store.of("m1")?.kind, "edit"); assert.equal(store.byId(w.sent[0].id)?.to, "production"); assert.equal(w.saved().length, 1);
});
test("an edit that wasn't sent leaves no mark", async (t) => {
  clock(t); const w = world({ send: async () => { throw new Error("offline"); } }), { store, actions } = w.app();
  await assert.rejects(actions.edit(msg(), "x y z")); assert.equal(store.size, 0); assert.equal(w.saved().length, 0);
});
test("a second edit compares with the first one", async (t) => {
  clock(t); const w = world(), { actions } = w.app();
  await actions.edit(msg(), "Deploy the build to production and test it"); mock.timers.tick(10);
  await actions.edit(msg(), "Deploy the build to preview and test it");
  assert.match(w.sent[1].text, /I wrote "production", I meant "preview"/); assert.equal(actions.current(msg()), "Deploy the build to preview and test it");
});
test("taking back tells the agent after the Undo time, once", async (t) => {
  clock(t); const w = world(), { store, actions } = w.app(), other = w.app();
  await actions.takeBack(msg()); assert.equal(store.of("m1")?.state, "pending"); assert.equal(other.store.of("m1")?.state, "pending");
  mock.timers.tick(UNDO_MS - 1); await flush(); assert.equal(w.sent.length, 0);
  mock.timers.tick(1); await flush(); assert.equal(w.sent.length, 1); assert.equal(store.of("m1")?.state, "sent");
  mock.timers.tick(60_000); await flush(); assert.equal(w.sent.length, 1); assert.equal(w.saved()[0].words, undefined);
});
test("undo in any app: nothing is sent, the mark is gone everywhere", async (t) => {
  clock(t); const w = world(), a = w.app(), b = w.app();
  await a.actions.takeBack(msg()); await b.actions.undo(w.saved()[0].id);
  mock.timers.tick(60_000); await flush();
  assert.equal(w.sent.length, 0); assert.equal(a.store.size, 0); assert.equal(b.store.size, 0); assert.equal(w.saved().length, 0);
});
test("undo before the host answered", async (t) => {
  clock(t); const w = world(), { store, actions } = w.app(); const going = actions.takeBack(msg());
  await actions.undo(store.all()[0].id); await going; mock.timers.tick(60_000); await flush();
  assert.equal(w.sent.length, 0); assert.equal(w.saved().length, 0); assert.equal(store.size, 0);
});
test("the app closes during the Undo time: the next one still tells the agent", async (t) => {
  clock(t); const w = world(), a = w.app(); await a.actions.takeBack(msg()); a.close();
  mock.timers.tick(3_600_000); assert.equal(w.sent.length, 0); w.app(); mock.timers.tick(1); await flush();
  assert.equal(w.sent.length, 1); assert.match(w.sent[0].text, /^Ignore my message from 10:40/);
});
test("the agent can't be reached: not taken back, and the person hears it", async (t) => {
  clock(t); const w = world({ send: async () => { throw new Error("offline"); } }), { store, actions } = w.app();
  await actions.takeBack(msg()); mock.timers.tick(UNDO_MS); await flush();
  assert.equal(store.of("m1"), undefined); assert.match(store.problem!.text, /not taken back: offline/);
});
test("a waiting message is really changed, files and all, and no correction is sent", async (t) => {
  clock(t); const w = world(), { store, actions } = w.app(), files = [{ type: "text" }];
  w.queue.push(queued("q1", "old", { attachments: files, providerSwitch: { provider: "p", model: null, providerOptions: { a: 1 } } }));
  await actions.edit((await actions.last("a"))!, "new");
  assert.deepEqual(w.sent.map((s) => [s.text, s.how]), [["new", "queue"]]); assert.equal(w.sent[0].options.attachments, files); assert.deepEqual(w.sent[0].options.providerSwitch, { provider: "p", options: { a: 1 } }); assert.equal(store.size, 0);
});
test("a waiting message taken back is gone, and Undo puts it back", async (t) => {
  clock(t); const w = world(), { store, actions } = w.app(); w.queue.push(queued("q1", "old"));
  await actions.runOnLast("a", "take-back"); assert.equal(w.queue.length, 0); assert.equal(w.sent.length, 0);
  store.offer!.undo(); await flush(); assert.deepEqual(w.sent.map((s) => [s.text, s.how]), [["old", "queue"]]);
});
test("it left the queue while the box was open: a correction for that very message, or a plain error", async (t) => {
  clock(t); const w = world(), { actions } = w.app(); w.queue.push(queued("q1", "Deploy the build to staging and test it")); const m = (await actions.last("a"))!; w.queue.length = 0;
  await assert.rejects(actions.edit(m, "x"), /sending this message right now/); assert.equal(w.sent.length, 0);
  w.tail.push({ timestamp: new Date(T0).toISOString(), item: { type: "user_message", text: m.text, clientMessageId: "q1", messageId: "p1" } });
  await actions.edit(m, "Deploy the build to production and test it"); assert.match(w.sent[0].text, /^Correction/); assert.deepEqual(w.saved()[0].of, ["q1", "p1"]);
});
test("re-queueing fails: the old message goes back", async (t) => {
  clock(t); let n = 0; const put: string[] = []; const w = world({ send: async (_a, text) => { if (!n++) throw new Error("refused"); put.push(text); } }), { actions } = w.app();
  w.queue.push(queued("q1", "old")); await assert.rejects(actions.edit((await actions.last("a"))!, "new"), /refused/); assert.deepEqual(put, ["old"]);
});
test("'my last message' is the newest one, never our correction, an agent's queued one, or an older one instead", async (t) => {
  clock(t); const w = world(), { store, actions } = w.app(); const at = new Date(T0).toISOString();
  w.tail.push({ timestamp: at, item: { type: "user_message", text: "older", messageId: "m0" } }, { timestamp: at, item: { type: "user_message", text: msg().text, messageId: "m1" } });
  await actions.edit(msg(), "Something else entirely, please"); w.tail.push({ timestamp: at, item: { type: "user_message", text: w.sent[0].text, messageId: w.sent[0].id } });
  w.queue.push(queued("q1", "from an agent", { sender: { kind: "agent_message" } }));
  assert.deepEqual((await actions.last("a"))!.ids, ["m1"]);
  await actions.runOnLast("a", "take-back"); mock.timers.tick(UNDO_MS); await flush();
  await actions.runOnLast("a", "take-back"); assert.match(store.problem!.text, /already taken back/); assert.equal(w.saved().filter((c) => c.kind === "take-back").length, 1);
});
test("rows are asked for again only when a row starts or stops being ours", async (t) => {
  clock(t); const w = world(), { store, actions } = w.app(); let n = 0; store.onRows(() => n++);
  await actions.takeBack(msg()); assert.equal(n, 1); mock.timers.tick(UNDO_MS); await flush(); assert.equal(store.of("m1")?.state, "sent"); assert.equal(n, 1);
});
