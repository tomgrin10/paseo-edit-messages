import { test } from "node:test";
import assert from "node:assert/strict";
import { picture } from "../client/picture.ts";

test("a picture on the host is drawn, whatever its name", () => {
  assert.equal(picture({ name: "a [1].png", path: "/srv/up/a (1).png" }), "![a  1 .png](</srv/up/a (1).png>)");
  assert.equal(picture({ name: "x\n![y](z)", path: "/p.png" }), "![x ! y (z)](</p.png>)");
});
test("without a place, or with one that would break out of the link, only its name shows", () => {
  assert.equal(picture({ name: "a.png", path: "" }), null); assert.equal(picture({ name: "a.png", path: "/a>)\n# hi" }), null);
});
