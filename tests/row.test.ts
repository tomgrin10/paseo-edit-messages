import { test } from "node:test";
import assert from "node:assert/strict";
import { readRow as read } from "../client/row-buttons.ts";

const props = (over = {}) => ({ itemId: "i1", serverId: "h1", agentId: "a1", messageId: "m1", message: "Hi", timestamp: 5, images: [], attachments: [], ...over });
const me = { accountId: "me", alone: false }, readRow = (row: object) => read(row, me);
const mine = { id: "i1", kind: "user_message", author: { accountId: "me", label: "Dana" }, clientMessageId: "msg_1_a" };
const row = (p: object | null, alternate: object | null = null, item: object | null = mine) => ({ __reactFiber$x: { memoizedProps: { style: 1 }, alternate: null, return: p && { memoizedProps: p, alternate: alternate && { memoizedProps: alternate }, return: { memoizedProps: null, alternate: null, return: { memoizedProps: { item }, alternate: null, return: null } } } } });

test("reads the row's own message", () => assert.deepEqual(readRow(row(props({ images: [{ fileName: "a.png" }], attachments: [{ title: "Issue" }] }))), { hostId: "h1", message: { agentId: "a1", ids: ["m1"], text: "Hi", sentAt: 5, files: ["a.png", "Issue"] } }));
test("not on a message from an agent, on its way, or without an id", () => { for (const over of [{ sender: { id: "x" } }, { isPending: true }, { messageId: undefined }]) assert.equal(readRow(row(props(over))), "not-yours"); });
test("two copies that disagree about the message count for nothing", () => { assert.equal(readRow(row(props(), props({ itemId: "i0" }))), "not-yours"); assert.equal(readRow(row(props(), props({ message: "Other" }))), "not-yours"); assert.equal(typeof readRow(row(props(), props({ isPending: true }))), "object"); });
test("a row built differently is unknown", () => { for (const r of [{}, row(null), row(props({ timestamp: "10:40" })), row(props({ agentId: undefined }))]) assert.equal(readRow(r), "unknown"); });
test("not on a message a plugin wrote or brought in, and unknown when the chat item isn't there", () => {
  assert.equal(readRow(row(props(), null, { id: "i1", kind: "user_message" })), "not-yours");
  assert.equal(readRow(row(props(), null, { ...mine, clientMessageId: "0b0f3c1e-8f55-4c0e-9d3e-0a6c3a1b2c3d" })), "not-yours");
  for (const item of [null, { ...mine, id: "i2" }, { ...mine, kind: "plugin" }]) assert.equal(readRow(row(props(), null, item)), "unknown");
});
test("just sent: the older of the two copies still says it is on its way", () => {
  const before = props({ isPending: true, messageId: undefined });
  for (const r of [row(before, props()), row(props(), before)]) assert.equal(typeof readRow(r), "object");
  assert.equal(readRow(row(before, before)), "not-yours");
  const late = row(props(), null, { id: "i1", kind: "user_message" }) as any; late.__reactFiber$x.return.return.return.alternate = { memoizedProps: { item: mine } };
  assert.equal(typeof readRow(late), "object");
});
test("not on what someone else wrote, and on nothing until we know who this is", () => {
  assert.equal(readRow(row(props(), null, { ...mine, author: { accountId: "someone", label: "Noa" } })), "not-yours");
  assert.equal(read(row(props()), null), "not-yours");
});
