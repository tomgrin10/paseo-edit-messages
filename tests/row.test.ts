import { test } from "node:test";
import assert from "node:assert/strict";
import { readRow } from "../client/row-buttons.ts";

const props = (over = {}) => ({ itemId: "i1", serverId: "h1", agentId: "a1", messageId: "m1", message: "Hi", timestamp: 5, images: [], attachments: [], ...over });
const row = (p: object | null, alternate: object | null = null) => ({ __reactFiber$x: { memoizedProps: { style: 1 }, alternate: null, return: p && { memoizedProps: p, alternate: alternate && { memoizedProps: alternate }, return: null } } });

test("reads the row's own message", () => assert.deepEqual(readRow(row(props({ images: [{ fileName: "a.png" }], attachments: [{ title: "Issue" }] }))), { hostId: "h1", message: { agentId: "a1", ids: ["m1"], text: "Hi", sentAt: 5, files: ["a.png", "Issue"] } }));
test("not on a message from an agent, on its way, or without an id", () => { for (const over of [{ sender: { id: "x" } }, { isPending: true }, { messageId: undefined }]) assert.equal(readRow(row(props(over))), "not-yours"); });
test("two copies that disagree about the message count for nothing", () => { assert.equal(readRow(row(props(), props({ itemId: "i0" }))), "not-yours"); assert.equal(readRow(row(props(), props({ message: "Other" }))), "not-yours"); assert.equal(typeof readRow(row(props(), props({ isPending: true }))), "object"); });
test("a row built differently is unknown", () => { for (const r of [{}, row(null), row(props({ timestamp: "10:40" })), row(props({ agentId: undefined }))]) assert.equal(readRow(r), "unknown"); });
