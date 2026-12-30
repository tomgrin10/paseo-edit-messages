import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("the icon is a 256x256 PNG: the publish workflow refuses any other size", () => {
  const { icon } = JSON.parse(readFileSync("paseo-plugin.json", "utf8")), png = readFileSync(icon);
  assert.equal(png.toString("latin1", 1, 4), "PNG");
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [256, 256]);
});
