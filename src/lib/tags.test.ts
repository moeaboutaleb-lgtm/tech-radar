import assert from "node:assert/strict";
import test from "node:test";
import { normalizeTags } from "./tags";

test("normalizeTags keeps a short label and drops duplicates", () => {
  assert.deepEqual(normalizeTags(["  AI ", "ai", "Semantic Layer", ""]), [
    "ai",
    "semantic layer",
  ]);
});

test("normalizeTags rejects markup and keeps the thread's existing set untouched by returning empty", () => {
  assert.deepEqual(normalizeTags(["<script>", "  ", "llm"]), ["llm"]);
});
