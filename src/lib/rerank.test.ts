import assert from "node:assert/strict";
import test from "node:test";
import { PURPOSE_INSTRUCTION, purposeQueryText } from "./purpose";
import {
  RERANK_MAX_DOCS,
  RERANK_TOKEN_BUDGET,
  estimateRerankTokens,
  planRerankBatches,
} from "./rerank";

test("a typical refresh fits one Voyage rerank request", () => {
  const query = purposeQueryText();
  const documents = Array.from({ length: 300 }, (_, index) => `Title ${index}\n${"word ".repeat(80)}`);
  const batches = planRerankBatches(documents, query);
  assert.equal(batches.length, 1);
  assert.equal(batches[0]!.length, documents.length);
});

test("rerank batches stay inside the Voyage request limits", () => {
  const query = purposeQueryText();
  const documents = Array.from({ length: 2500 }, (_, index) => `Title ${index}\n${"word ".repeat(80)}`);
  const batches = planRerankBatches(documents, query);
  assert.ok(batches.length > 1);
  assert.equal(batches.flat().length, documents.length);
  const queryTokens = estimateRerankTokens(query);
  for (const batch of batches) {
    assert.ok(batch.length > 0);
    assert.ok(batch.length <= RERANK_MAX_DOCS);
    const tokens = batch.reduce((sum, doc) => sum + queryTokens + estimateRerankTokens(doc), 0);
    assert.ok(tokens <= RERANK_TOKEN_BUDGET);
  }
});

test("the planner query is the standing purpose instruction", () => {
  assert.equal(purposeQueryText().startsWith(PURPOSE_INSTRUCTION), true);
});
