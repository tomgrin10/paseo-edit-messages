import { test } from "node:test";
import assert from "node:assert/strict";
import { isYours } from "../shared/whose.ts";

const author = { label: "Dana" }, plain = "0b0f3c1e-8f55-4c0e-9d3e-0a6c3a1b2c3d";
test("yours: typed in Paseo or on the phone, spoken with Dictation, sent from Send to Paseo, sent later with Defer", () => {
  for (const m of [{ author, clientMessageId: "msg_1700000000000_ab12cd" }, { author, clientMessageId: plain }, { author }, { clientMessageId: `by-person:${plain}` }]) assert.equal(isYours(m), true, JSON.stringify(m));
});
test("not yours: a plugin's own words, Slack's, and what an agent put into Defer", () => {
  for (const m of [{}, { clientMessageId: plain }, { author, clientMessageId: `slack-${plain}` }, { author, clientMessageId: `by-agent:${plain}` }]) assert.equal(isYours(m), false, JSON.stringify(m));
});
