import { test } from "node:test";
import assert from "node:assert/strict";
import { editWords, firstWords, smallChange, takeBackWords } from "../shared/words.ts";

const now = new Date(2026, 11, 29, 11, 0);
const at = new Date(2026, 11, 29, 10, 40);

test("one changed word says what changed", () => {
  assert.equal(editWords({ text: "Deploy the new build to staging and run the smoke tests", sentAt: at }, "Deploy the new build to production and run the smoke tests", now),
    'Correction to my message from 10:40 ("Deploy the new build to staging and run the…"): I wrote "staging", I meant "production". The rest stays the same.');
});
test("a bigger change sends the whole new text", () => {
  assert.equal(editWords({ text: "Fix the login page", sentAt: at }, "Leave the login page, look at signup first", now),
    'Correction to my message from 10:40 ("Fix the login page"). Use this instead:\n\nLeave the login page, look at signup first');
});
test("a word that appears twice is not called a small change", () => {
  assert.equal(smallChange("copy a to b then copy a to c", "copy a to b then copy d to c"), null);
});
test("added or removed words are not a small change", () => {
  assert.equal(smallChange("run all the tests now", "run all the unit tests now"), null);
  assert.equal(smallChange("run all the unit tests now", "run all the tests now"), null);
});
test("a changed line break or list keeps its layout by sending the whole text", () => {
  const next = "Do these things:\n- first\n- second";
  assert.ok(editWords({ text: "Do these things: - first - second", sentAt: at }, next, now).endsWith(next));
});
test("taking back names the message, the day when it was not today, and its files", () => {
  assert.equal(takeBackWords({ text: "Delete the old branches", sentAt: new Date(2026, 11, 28, 9, 5), files: ["list.csv"] }, now),
    'Ignore my message from 28 Dec, 09:05 ("Delete the old branches"). That includes the file on it: list.csv. If you already did something because of it, tell me what.');
});
test("first words cut at a word", () => {
  assert.equal(firstWords("a".repeat(80)).length, 49);
  assert.equal(firstWords("one\n two"), "one two");
});
