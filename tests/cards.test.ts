import { test } from "node:test";
import assert from "node:assert/strict";
import { Actions, type Host } from "../client/actions.ts";
import { addCards, addEditor, cardWords, editorOf, onMeeting, type Cards } from "../client/cards.ts";
import { corrected } from "../client/corrected.ts";
import { editor } from "../client/editor.ts";
import { Store } from "../client/store.ts";
import type { Correction } from "../shared/contract.ts";

const T0 = new Date(2026, 11, 29, 10, 40).getTime(), ID = "by-person:1", IDS = ["m1", ID];
const HEAD = "[Sent from Graphite — github/acme/app PR #12]\nPR: https://example.com/12\n\n", WORDS = "Fix the login page, then tell me";
/** Stands in for a plugin with cards: the header, a blank line, the person's own words. */
const card = (host: string | null = "h1"): Omit<Cards, "version"> => ({ hostId: () => host, words: ({ text, clientMessageId }) => (clientMessageId?.startsWith("by-person:") && text.startsWith("[Sent from") ? text.slice(text.indexOf("\n\n") + 2) : null) });
const none = { hostId: () => "h1", state: () => null, subscribe: () => () => {}, edit() {}, takeBack() {}, undo() {} };

/** One app on host h1, wired like index.client.tsx. `drawn` is what Paseo shows for the message: asked again only when the transformer is a new one. */
function app(scope: Record<symbol, unknown> = {}) {
  const sent: string[] = [], tail: any[] = [{ timestamp: new Date(T0).toISOString(), item: { type: "user_message", text: HEAD + WORDS, messageId: "m1", clientMessageId: ID } }], store = new Store();
  let saved: Correction[] = [];
  const host: Host = {
    send: async (_a, text) => { sent.push(text); }, tail: async () => tail, queue: async () => [], withdraw: async () => null, behavior: () => "steer", me: async () => ({ accountId: "me", alone: true }),
    save: async (c) => (saved = [...saved.filter((s) => s.id !== c.id), c]), hold: async (c) => (saved = [...saved.filter((s) => s.id !== c.id), c]),
    undo: async (id) => ({ undone: true, corrections: (saved = saved.filter((s) => s.id !== id)) }), cardWords: (m) => cardWords("h1", m, scope),
  };
  const actions = new Actions(store, host); let current: any = null, asked: any = null, answer: string | null = null, added = 0;
  const rows = corrected(store, host.cardWords, (t) => { current = t; added++; return () => { if (current === t) current = null; }; });
  const off = onMeeting(rows.again, scope), leave = addEditor(editor(store, actions, () => "h1", () => ({ accountId: "me", alone: true })), scope);
  const drawn = () => { if (asked !== current) { asked = current; answer = current?.transform({ item: tail[0].item, phase: "complete" })?.items[0].kind ?? null; } return answer; };
  return { store, actions, sent, scope, drawn, added: () => added, host, saved: () => saved, stop() { leave(); off(); rows.stop(); } };
}
const from = (over = {}) => ({ agentId: "a", ids: IDS, words: WORDS, sentAt: T0, ...over });
const settled = () => new Promise((r) => setImmediate(r));

test("whoever comes first, the card finds the editor of its own host and hears when it goes", () => {
  for (const cardFirst of [true, false]) {
    const scope = {}; let heard = 0; const add = () => addEditor(none, scope), listen = () => onMeeting(() => heard++, scope);
    let leave = () => {}; if (cardFirst) { listen(); leave = add(); } else { leave = add(); listen(); }
    assert.ok(editorOf("h1", scope)); assert.equal(editorOf("h2", scope), null);
    heard = 0; leave(); leave(); assert.equal(heard, 1); assert.equal(editorOf("h1", scope), null);
  }
});
test("another version, another shape, no connection yet, or a card that throws: as if it wasn't there", () => {
  const scope: Record<symbol, any> = {}, m = { text: HEAD + WORDS, clientMessageId: ID }; addEditor(none, scope); addCards(card(), scope);
  const at = scope[Symbol.for("paseo-edit-messages.cards")]; assert.equal(cardWords("h1", m, scope), WORDS); assert.equal(cardWords("h2", m, scope), null); assert.equal(cardWords(null, m, scope), null);
  for (const e of [...at.editors, ...at.cards]) e.version = 2; assert.equal(editorOf("h1", scope), null); assert.equal(cardWords("h1", m, scope), null);
  addCards({ hostId: () => null, words: () => "x" }, scope); addCards({ hostId: () => "h1", words: () => { throw new Error("no"); } }, scope); assert.equal(cardWords("h1", m, scope), null);
  addCards(card(), scope); assert.equal(cardWords("h1", m, scope), WORDS);
  at.shape = 2; assert.equal(editorOf("h1", scope), null); addEditor(none, scope)(); assert.equal(cardWords("h1", m, scope), null);
});
test("edit from a card: only the person's words, and the agent hears that the rest still counts", async () => {
  const w = app(); addCards(card(), w.scope); const e = editorOf("h1", w.scope)!; assert.equal(e.state(IDS), null);
  e.edit(from()); const m = w.store.editing!; assert.equal(w.actions.current(m), WORDS);
  await w.actions.edit(m, "Leave the login page. Look at signup first");
  assert.equal(w.sent[0], 'Correction to my message from ' + w.sent[0].split("from ")[1].split(" (")[0] + ' ("Fix the login page, then tell me"). Only my own words change; the rest of that message still counts. Use this instead:\n\nLeave the login page. Look at signup first');
  assert.deepEqual(e.state(IDS), { kind: "edited" }); assert.equal(e.state(IDS), e.state(["m1"])); assert.equal(w.saved()[0].part, true);
  // The card only ever has the first words. The box opens with the newest, and compares with those.
  e.edit(from()); assert.equal(w.actions.current(w.store.editing!), "Leave the login page. Look at signup first");
  await w.actions.edit(w.store.editing!, "Leave the login page. Look at checkout first"); assert.match(w.sent[1], /I wrote "signup", I meant "checkout"\. The rest stays the same\.$/);
});
test("take back and undo from a card", async () => {
  const w = app(); addCards(card(), w.scope); const e = editorOf("h1", w.scope)!; let heard = 0; e.subscribe(() => heard++);
  e.takeBack(from()); assert.deepEqual(e.state(IDS), { kind: "taken-back", undo: true }); assert.ok(heard); await settled(); assert.match(w.saved()[0].words!, /^Ignore my message .*"Fix the login page, then tell me"/);
  assert.deepEqual(w.store.offers, []);
  e.undo(IDS); await settled(); assert.equal(e.state(IDS), null); assert.equal(w.saved().length, 0);
  e.takeBack(from()); await settled(); w.actions.received(w.saved().map((c) => ({ ...c, state: "sent" as const }))); assert.deepEqual(e.state(IDS), { kind: "taken-back", undo: false });
  e.undo(IDS); await settled(); assert.equal(w.saved().length, 1);
  w.store.set({ editing: null }); e.edit(from()); assert.equal(w.store.editing, null); assert.match(w.store.problem!.text, /already taken back/);
});
test("a card can't pass off a message without the person's own id", async () => {
  const w = app(), e = editorOf("h1", w.scope)!, theirs = from({ ids: ["m1", "2f1c4e1e-0000-4000-8000-000000000000"] });
  e.edit(theirs); assert.equal(w.store.editing, null); assert.match(w.store.problem!.text, /can't tell/); e.takeBack(theirs); await settled(); assert.equal(w.saved().length, 0);
});
test("the commands show only the person's words of a card too", async () => {
  const w = app(); assert.equal((await w.actions.last("a"))!.text, HEAD + WORDS); addCards(card(), w.scope);
  const m = (await w.actions.last("a"))!; assert.equal(m.text, WORDS); assert.equal(m.part, true); assert.deepEqual(m.ids, IDS);
});
test("a message on screen turns from bubble to card and back, as the card's plugin comes, goes and reloads", async () => {
  const w = app(); assert.equal(w.drawn(), null); assert.equal(w.added(), 0);
  let leave = addCards(card(), w.scope); assert.equal(w.added(), 0, "nothing for Paseo to ask while nothing is corrected"); leave();
  await w.actions.edit((await w.actions.last("a"))!, HEAD + "Something else"); assert.equal(w.drawn(), "old-message");
  leave = addCards(card(), w.scope); assert.equal(w.drawn(), null); leave(); assert.equal(w.drawn(), "old-message");
  const again = addCards(card(), w.scope); assert.equal(w.drawn(), null); again(); addCards(card(), w.scope); assert.equal(w.drawn(), null);
  // Made without the card, so it holds the whole message. The card's box still opens with the words alone.
  editorOf("h1", w.scope)!.edit(from()); assert.equal(w.actions.current(w.store.editing!), "Something else");
});
test("another host's card leaves this host's message alone", async () => {
  const w = app(); addCards(card("h2"), w.scope); await w.actions.edit((await w.actions.last("a"))!, "x y z"); assert.equal(w.drawn(), "old-message");
});
test("this plugin reloads: the card finds the new one, with what was corrected before", async () => {
  const scope = {}; const a = app(scope); addCards(card(), scope); editorOf("h1", scope)!.takeBack(from()); await settled(); const saved = a.saved(), old = editorOf("h1", scope); a.stop(); assert.equal(editorOf("h1", scope), null);
  const b = app(scope); b.actions.received(saved); const now = editorOf("h1", scope)!; assert.notEqual(now, old); assert.equal(now.state(IDS)?.kind, "taken-back"); assert.equal(b.drawn(), null);
});
test("the card's plugin is gone: a second edit still tells the agent that the rest counts", async () => {
  const w = app(), leave = addCards(card(), w.scope); editorOf("h1", w.scope)!.edit(from()); await w.actions.edit(w.store.editing!, "Look at signup"); leave();
  const m = (await w.actions.last("a"))!; assert.equal(w.actions.current(m), "Look at signup"); await w.actions.edit(m, "Look at checkout and then at the cart"); assert.match(w.sent[1], /the rest of that message still counts/);
});
test("a waiting message that reached the agent while the box was open: only the words are corrected, unless the header changed", async () => {
  for (const [next, whole] of [[HEAD + "Look at signup", false], ["Look at signup", true]] as const) {
    const w = app(); addCards(card(), w.scope); await w.actions.edit({ ...from(), ids: [ID], text: HEAD + WORDS, files: [], queued: true }, next);
    assert.match(w.sent[0], /Look at signup$/); assert.equal(w.sent[0].includes("Only my own words"), !whole); assert.equal(w.sent[0].includes("[Sent from Graphite"), whole);
  }
});
