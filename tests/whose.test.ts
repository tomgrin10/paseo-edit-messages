import { test } from "node:test";
import assert from "node:assert/strict";
import { isYours, isYoursWaiting } from "../shared/whose.ts";

const uuid = "0b0f3c1e-8f55-4c0e-9d3e-0a6c3a1b2c3d", time = "1700000000000";
// Every form of id a real Paseo with many plugins had in its chats (values invented), with and without the person's name on it.
const FORMS: [id: string | undefined, whose: string, named: boolean, nameless: boolean][] = [
  [`msg_${time}_ab12cd`, "typed in Paseo, on any device", true, false],
  [`by-person:${uuid}`, "a plugin passed on what a person wrote here", true, true],
  [uuid, "sent without an id: mostly a plugin, like \"/compact ...\" or a batch of tasks", false, false],
  [undefined, "imported history", false, false],
  [`by-agent:${uuid}`, "an agent, sent later", false, false],
  ["slack:T0EXAMPLE:D0EXAMPLE:1700000000.000100-1700000000.000200", "written in Slack", false, false],
  [`slack-${uuid}`, "written in Slack", false, false],
  ["decisions:slack:wks_0123456789abcdef:Q7", "a plugin, about an answer given in Slack", false, false],
  ["answer:ctx-1a2b", "a plugin, passing on an answer", false, false],
  [`checks-${uuid}-ab12cd`, "a plugin, about checks", false, false],
  [`scheduled-${uuid}-ab12cd`, "a plugin, at a set time", false, false],
  [`pr-repair-${uuid}`, "a plugin, about a pull request", false, false],
  [`background-restart-${uuid}-${time}`, "a plugin, after a restart", false, false],
];
for (const [id, whose, named, nameless] of FORMS) test(`${id?.replace(uuid, "<uuid>") ?? "no id"}: ${whose}`, () => {
  const me = { accountId: "dana", alone: true }, several = { ...me, alone: false }, author = { accountId: "dana", label: "Dana" };
  assert.equal(isYours({ author, clientMessageId: id }, me), named, "with my name on it");
  assert.equal(isYours({ clientMessageId: id }, me), nameless, "with no name on it");
  assert.equal(isYours({ author, clientMessageId: id }, several), named, "with my name on it, among several people");
  assert.equal(isYours({ clientMessageId: id }, several), false, "with no name on it, among several people");
  assert.equal(isYours({ author: { accountId: "noa", label: "Dana" }, clientMessageId: id }, several), false, "from someone else, even of the same name");
  assert.equal(isYours({ author, clientMessageId: id }, null), false, "before we know who this is");
});
test("a waiting message has no name, so among several people it is nobody's", () => {
  for (const id of [`msg_${time}_ab12cd`, `by-person:${uuid}`]) { assert.equal(isYoursWaiting(id, { accountId: "dana", alone: true }), true); assert.equal(isYoursWaiting(id, { accountId: "dana", alone: false }), false); }
});
