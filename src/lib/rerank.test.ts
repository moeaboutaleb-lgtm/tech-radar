import assert from "node:assert/strict";
import test from "node:test";
import { PURPOSE_INSTRUCTION, purposeQueryText } from "./purpose";
import { planRerankBatches } from "./rerank";

test("rerank batches stay small enough for the unpaid Voyage limit", () => {
  const query = purposeQueryText();
  const documents = Array.from({ length: 40 }, (_, index) => `Title ${index}\n${"word ".repeat(80)}`);
  const batches = planRerankBatches(documents, query);
  assert.ok(batches.length > 1);
  assert.equal(batches.flat().length, documents.length);
  for (const batch of batches) {
    assert.ok(batch.length <= 8);
    assert.ok(batch.length > 0);
  }
});

test("the planner query is the standing purpose instruction", () => {
  assert.equal(purposeQueryText().startsWith(PURPOSE_INSTRUCTION), true);
});
