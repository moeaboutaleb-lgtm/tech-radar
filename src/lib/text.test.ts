import assert from "node:assert/strict";
import test from "node:test";
import { httpUrl, plainText } from "./text";

test("plain text drops feed markup", () => {
  assert.equal(
    plainText('<p>A <a href="https://example.com">method</a> &amp; a result.</p>'),
    "A method & a result.",
  );
});

test("only http links are opened", () => {
  assert.equal(httpUrl("https://simonwillison.net/2026/"), "https://simonwillison.net/2026/");
  assert.equal(httpUrl("javascript:alert(1)"), null);
});
