import { mock, test } from "node:test";
import assert from "node:assert/strict";
import { Actions, type Host, type QueueItem } from "../client/actions.ts";
import { Store, type Message } from "../client/store.ts";
import { UNDO_MS, type Correction } from "../shared/contract.ts";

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
    hold: async (c) => { saved = [...saved.filter((s) => s.id !== c.id), c]; return push(); },
    undo: async (id) => { const c = saved.find((s) => s.id === id); if (c?.state === "sent") return { undone: false, corrections: saved }; saved = saved.filter((s) => s.id !== id); return { undone: true, corrections: push() }; },
    behavior: () => "steer", me: async () => ({ accountId: "me", alone: true }), cardWords: () => null, ...over,
  };
  const app = () => { const store = new Store(), actions = new Actions(store, host); apps.push(actions); actions.received(saved); return { store, actions, close() { apps.splice(apps.indexOf(actions), 1); } }; };
  return { app, sent, queue, tail, saved: () => saved, told: () => { saved = saved.map((c) => ({ ...c, state: "sent" as const })); push(); } };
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
test("taking back: dimmed at once in every app, held by the host with how it should go out", async (t) => {
  clock(t); const w = world(), { store, actions } = w.app(), other = w.app(); const going = actions.takeBack(msg());
  assert.equal(store.of("m1")?.state, "pending"); await going; assert.equal(other.store.of("m1")?.state, "pending");
  assert.equal(w.sent.length, 0); assert.equal(w.saved()[0].behavior, "steer"); assert.match(w.saved()[0].words!, /^Ignore my message from 10:40/);
});
test("undo in any app: the mark is gone everywhere", async (t) => {
  clock(t); const w = world(), a = w.app(), b = w.app(); await a.actions.takeBack(msg()); await b.actions.undo(w.saved()[0].id);
  assert.equal(a.store.size, 0); assert.equal(b.store.size, 0); assert.equal(w.saved().length, 0);
});
test("undo before the host answered", async (t) => {
  clock(t); const w = world(), { store, actions } = w.app(); const going = actions.takeBack(msg()); await actions.undo(store.all()[0].id); await going;
  assert.equal(w.saved().length, 0); assert.equal(store.size, 0);
});
test("undo too late says so and keeps the mark", async (t) => {
  clock(t); const w = world(), { store, actions } = w.app(); await actions.takeBack(msg()); w.told(); await actions.undo(w.saved()[0].id);
  assert.match(store.problem!.text, /Too late/); assert.equal(store.of("m1")?.kind, "take-back");
});
test("the host can't be reached: not taken back, and the person hears it", async (t) => {
  clock(t); const w = world({ hold: async () => { throw new Error("offline"); } }), { store, actions } = w.app();
  await assert.rejects(actions.takeBack(msg()), /not taken back: offline/); assert.equal(store.of("m1"), undefined);
});
test("a clock that runs behind doesn't put a take-back before the edit it follows", async (t) => {
  clock(t); const w = world(), { store, actions } = w.app(); await actions.edit(msg(), "Something else entirely, please"); w.saved()[0].at += 3_600_000; actions.received(w.saved());
  await actions.takeBack(msg()); assert.equal(store.of("m1")?.kind, "take-back");
});
test("a changed waiting message that lost its place says so, one that was last says nothing", async (t) => {
  clock(t); const w = world(), { store, actions } = w.app(); w.queue.push(queued("msg_1_q1", "old")); await actions.edit((await actions.last("a"))!, "new"); assert.deepEqual(store.offers, []);
  w.queue.push(queued("msg_1_q2", "old")); w.queue.push(queued("msg_1_q3", "from an agent", { sender: { kind: "agent_notification" }, enqueuedAt: new Date(T0 + 5).toISOString() }));
  await actions.edit((await actions.last("a"))!, "new"); assert.match(store.offers[0].label, /now last in line/); assert.equal(store.offers[0].undo, undefined);
});
test("a waiting message is really changed, files and all, and no correction is sent", async (t) => {
  clock(t); const w = world(), { store, actions } = w.app(), files = [{ type: "text" }];
  w.queue.push(queued("msg_1_q1", "old", { attachments: files, providerSwitch: { provider: "p", model: null, providerOptions: { a: 1 } } }));
  await actions.edit((await actions.last("a"))!, "new");
  assert.deepEqual(w.sent.map((s) => [s.text, s.how]), [["new", "queue"]]); assert.equal(w.sent[0].options.attachments, files); assert.deepEqual(w.sent[0].options.providerSwitch, { provider: "p", options: { a: 1 } }); assert.equal(store.size, 0);
});
test("a waiting message taken back is gone, and Undo puts it back", async (t) => {
  clock(t); const w = world(), { store, actions } = w.app(); w.queue.push(queued("msg_1_q1", "old"));
  await actions.runOnLast("a", "take-back"); assert.equal(w.queue.length, 0); assert.equal(w.sent.length, 0);
  store.offers[0].undo!(); await flush(); assert.deepEqual(w.sent.map((s) => [s.text, s.how]), [["old", "queue"]]);
});
test("it left the queue while the box was open: a correction for that very message, or a plain error", async (t) => {
  clock(t); const w = world(), { actions } = w.app(); w.queue.push(queued("msg_1_q1", "Deploy the build to staging and test it")); const m = (await actions.last("a"))!; w.queue.length = 0;
  await assert.rejects(actions.edit(m, "x"), /sending this message right now/); assert.equal(w.sent.length, 0);
  w.tail.push({ timestamp: new Date(T0).toISOString(), item: { type: "user_message", author: { accountId: "me" }, text: m.text, clientMessageId: "msg_1_q1", messageId: "p1" } });
  await actions.edit(m, "Deploy the build to production and test it"); assert.match(w.sent[0].text, /^Correction/); assert.deepEqual(w.saved()[0].of, ["msg_1_q1", "p1"]);
});
test("'my last message' is the newest one, never our correction or an older one instead", async (t) => {
  clock(t); const w = world(), { store, actions } = w.app(); const at = new Date(T0).toISOString();
  w.tail.push({ timestamp: at, item: { type: "user_message", author: { accountId: "me" }, text: "older", messageId: "m0", clientMessageId: "msg_1_m0" } }, { timestamp: at, item: { type: "user_message", author: { accountId: "me" }, text: msg().text, messageId: "m1", clientMessageId: "msg_1_m1" } });
  await actions.edit(msg(), "Something else entirely, please"); w.tail.push({ timestamp: at, item: { type: "user_message", author: { accountId: "me" }, text: w.sent[0].text, messageId: w.sent[0].id } });
  assert.deepEqual((await actions.last("a"))!.ids, ["m1", "msg_1_m1"]);
  await actions.runOnLast("a", "take-back"); w.told();
  await actions.runOnLast("a", "take-back"); assert.match(store.problem!.text, /already taken back/); assert.equal(w.saved().filter((c) => c.kind === "take-back").length, 1);
});
test("rows are asked for again only when a row starts or stops being ours", async (t) => {
  clock(t); const w = world(), { store, actions } = w.app(); let n = 0; store.onRows(() => n++);
  await actions.takeBack(msg()); assert.equal(n, 1); w.told(); assert.equal(store.of("m1")?.state, "sent"); assert.equal(n, 1);
});
test("among several people only your own message counts, and one that waits could be anyone's", async (t) => {
  clock(t); const w = world({ me: async () => ({ accountId: "me", alone: false }) }), { store, actions } = w.app(), timestamp = new Date(T0).toISOString();
  w.tail.push({ timestamp, item: { type: "user_message", author: { accountId: "me" }, text: "mine", messageId: "m0", clientMessageId: "msg_1_m0" } });
  assert.equal((await actions.last("a"))?.text, "mine");
  w.tail.push({ timestamp, item: { type: "user_message", author: { accountId: "someone" }, text: "theirs", messageId: "m1", clientMessageId: "msg_1_m1" } });
  await actions.runOnLast("a", "take-back"); assert.match(store.problem!.text, /written by someone else/);
  w.queue.push(queued("msg_1_q", "whose?")); await actions.runOnLast("a", "edit"); assert.match(store.problem!.text, /can't tell whether you wrote it/);
  assert.equal(w.queue.length, 1); assert.equal(w.saved().length, 0); assert.equal(w.sent.length, 0); assert.equal(store.editing, null);
});
test("a message a plugin wrote or brought in is never yours, and never makes room for an older one", async (t) => {
  clock(t); const w = world(), { store, actions } = w.app(), at = new Date(T0).toISOString();
  w.tail.push({ timestamp: at, item: { type: "user_message", author: { accountId: "me" }, text: "mine", messageId: "m0", clientMessageId: "msg_1_m0" } }, { timestamp: at, item: { type: "user_message", text: "from Slack", messageId: "m1" } });
  await actions.runOnLast("a", "take-back"); assert.match(store.problem!.text, /came in through a plugin/); assert.equal(w.saved().length, 0);
});
test("the newest message is another agent's or a schedule's: said so, and never the older one of yours", async (t) => {
  clock(t); const at = new Date(T0).toISOString(), own = { timestamp: at, item: { type: "user_message", author: { accountId: "me" }, text: "mine", messageId: "m0", clientMessageId: "msg_1_m0" } };
  for (const [name, callId, said] of [["agent_message", "paseo-agent-message:x", /another agent/], ["heartbeat", "paseo-system:x", /a schedule/]] as const) {
    const w = world(), { store, actions } = w.app(); w.tail.push(own, { timestamp: at, item: { type: "tool_call", name, callId } });
    await actions.runOnLast("a", "take-back"); assert.match(store.problem!.text, said); assert.equal(w.saved().length, 0);
  }
  const w = world(), { store, actions } = w.app(); w.tail.push(own, { timestamp: at, item: { type: "tool_call", name: "agent_finished", callId: "paseo-agent-message:y" } }, { timestamp: at, item: { type: "tool_call", name: "bash", callId: "t1" } });
  assert.deepEqual((await actions.last("a"))!.ids, ["m0", "msg_1_m0"]);
  w.queue.push(queued("q1", "from an agent", { sender: { kind: "agent_message" } })); await actions.runOnLast("a", "edit"); assert.match(store.problem!.text, /another agent/); assert.equal(store.editing, null);
});
test("a waiting message counts only when its id says a person wrote it, and one on its way is not skipped", async (t) => {
  clock(t); const w = world(), { store, actions } = w.app(); w.tail.push({ timestamp: new Date(T0).toISOString(), item: { type: "user_message", author: { accountId: "me" }, text: "mine", messageId: "m0", clientMessageId: "msg_1_m0" } });
  for (const id of ["msg_1700000000000_ab12", "by-person:1"]) { w.queue.splice(0, 9, queued(id, "x")); assert.deepEqual((await actions.last("a"))!.ids, [id]); }
  for (const id of ["slack-1", "0b0f3c1e-8f55-4c0e-9d3e-0a6c3a1b2c3d"]) { w.queue.splice(0, 9, queued(id, "x")); await actions.runOnLast("a", "take-back"); assert.match(store.problem!.text, /can't tell whether you wrote it/); }
  w.queue.splice(0, 9, queued("msg_1700000000000_ab12", "x", { state: "dispatching" })); await actions.runOnLast("a", "take-back"); assert.match(store.problem!.text, /sending this message right now/); assert.equal(w.saved().length, 0);
});
