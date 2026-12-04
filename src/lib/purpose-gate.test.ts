import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  createMemoryPurposeCache,
  measureSemanticCollisions,
  SEMANTIC_MATCH_MIN,
} from "./purpose-cache";
import {
  assignScores,
  gateCandidates,
  scorePositivesThenRest,
  selectAdmitted,
  type GateDocument,
} from "./purpose-gate";
import {
  INSTRUCTION_VERSION,
  PurposeGateError,
  buildPurposeDocument,
  PURPOSE_CUTOFF,
  fifthPercentile,
  isPurposeBypassHost,
  purposeCacheKey,
  purposeQueryText,
  PURPOSE_INSTRUCTION,
  PURPOSE_QUERY,
} from "./purpose";
import { parseVoyageScores, rerankWithVoyage } from "./rerank";

const builder: GateDocument = {
  itemId: "builder",
  url: "https://pytorch.org/tutorials/example",
  title: "A course on the launch of a training loop",
  summary:
    "This course shows a builder how to train a model. The library went on sale as an open release, and the lesson is the method.",
  sourceName: "PyTorch",
  host: "pytorch.org",
  kind: "blog",
};

const gadget: GateDocument = {
  itemId: "gadget",
  url: "https://www.theverge.com/tech/1037317/meta-muse-charm",
  title: "Muse Charm launches this week, and it’s going on sale today",
  summary: "Meta has revealed that its Muse Charm AI gadget costs $299.",
  sourceName: "The Verge",
  host: "www.theverge.com",
  kind: "news",
};

test("the query prepends the standing instruction and has no sale blocklist", () => {
  const query = purposeQueryText();
  assert.equal(query, `${PURPOSE_INSTRUCTION}\n${PURPOSE_QUERY}`);
  assert.equal(query.startsWith(PURPOSE_INSTRUCTION), true);
  assert.equal(query.includes("Muse Charm"), false);
});

test("example.com is the only host bypass", () => {
  assert.equal(isPurposeBypassHost("https://example.com/sample/a"), true);
  assert.equal(isPurposeBypassHost("https://demo.example.com/a"), true);
  assert.equal(isPurposeBypassHost(gadget.url), false);
  assert.equal(isPurposeBypassHost("https://www.youtube.com/watch?v=1"), false);
});

test("a builder course that says launch and on sale is kept when the reranker scores it high", async () => {
  const seen: string[] = [];
  const decisions = await gateCandidates([builder, gadget], {
    cutoff: 0.5,
    voyageConfigured: true,
    cache: createMemoryPurposeCache(),
    rerank: async (documents) => {
      seen.push(...documents);
      return documents.map((document) =>
        document.includes("This course shows a builder") ? 0.91 : 0.12,
      );
    },
  });

  const course = decisions.find((row) => row.itemId === "builder");
  const sale = decisions.find((row) => row.itemId === "gadget");
  assert.ok(course);
  assert.ok(sale);
  assert.equal(course.keep, true);
  assert.equal(course.score, 0.91);
  assert.equal(sale.keep, false);
  assert.equal(sale.score, 0.12);
  assert.equal(seen.some((document) => document.includes("on sale")), true);
  assert.equal(seen.some((document) => document.includes("Muse Charm")), true);
  assert.equal(buildPurposeDocument(builder).includes("on sale"), true);
});

test("demo hosts skip the reranker and theverge does not", async () => {
  let calls = 0;
  const demo: GateDocument = {
    ...builder,
    itemId: "demo",
    url: "https://example.com/sample/course",
  };
  const decisions = await gateCandidates([demo], {
    cutoff: null,
    voyageConfigured: false,
    cache: createMemoryPurposeCache(),
    rerank: async () => {
      calls += 1;
      return [0];
    },
  });
  assert.equal(calls, 0);
  assert.equal(decisions[0]?.keep, true);
  assert.equal(decisions[0]?.via, "bypass");

  await assert.rejects(
    () =>
      gateCandidates([gadget], {
        cutoff: null,
        voyageConfigured: false,
        cache: createMemoryPurposeCache(),
        rerank: async () => {
          calls += 1;
          return [0.99];
        },
      }),
    (error: unknown) => {
      assert.ok(error instanceof PurposeGateError);
      assert.equal(error.code, "uncalibrated");
      return true;
    },
  );
  assert.equal(calls, 0);
});

test("exact cache and a different instruction version do not share a score", async () => {
  const cache = createMemoryPurposeCache();
  let calls = 0;
  const rerank = async (documents: string[]) => {
    calls += 1;
    return documents.map(() => 0.77);
  };
  const first = await assignScores([builder], { rerank, cache });
  assert.equal(first[0]?.via, "voyage");
  assert.equal(calls, 1);

  const second = await assignScores([builder], { rerank, cache });
  assert.equal(second[0]?.via, "exact");
  assert.equal(second[0]?.score, 0.77);
  assert.equal(calls, 1);

  const otherVersion = await assignScores([builder], {
    rerank,
    cache,
    instructionVersion: "purpose-v0",
  });
  assert.equal(otherVersion[0]?.via, "voyage");
  assert.equal(calls, 2);
  assert.notEqual(
    purposeCacheKey({
      fingerprint: first[0]!.fingerprint,
      instructionVersion: INSTRUCTION_VERSION,
      modelId: "rerank-3",
      cacheSpace: "c5-512-v1",
    }).includes(INSTRUCTION_VERSION),
    false,
  );
});

test("same text at a new URL can hit; a near-copy is scored again", async () => {
  const cache = createMemoryPurposeCache();
  let calls = 0;
  const rerank = async (documents: string[]) => {
    calls += 1;
    return documents.map((_, index) => 0.4 + index);
  };
  await assignScores([builder], { rerank, cache });
  const syndicated: GateDocument = {
    ...builder,
    itemId: "syndicated",
    url: "https://pytorch.org/tutorials/example?utm=1",
  };
  const again = await assignScores([syndicated], { rerank, cache });
  assert.equal(again[0]?.via, "semantic");
  assert.equal(again[0]?.score, 0.4);
  assert.ok((again[0]?.similarity ?? 0) >= SEMANTIC_MATCH_MIN);
  assert.equal(calls, 1);

  const edited: GateDocument = {
    ...builder,
    itemId: "edited",
    url: "https://pytorch.org/tutorials/example-2",
    title: `${builder.title.slice(0, 12)}x${builder.title.slice(13)}`,
  };
  const rescored = await assignScores([edited], { rerank, cache });
  assert.equal(rescored[0]?.via, "voyage");
  assert.equal(calls, 2);
});

test("positives are scored before Muse Charm is sent", async () => {
  const cache = createMemoryPurposeCache();
  let calls = 0;
  const result = await scorePositivesThenRest([builder], [gadget], {
    cache,
    rerank: async (documents) => {
      calls += 1;
      if (calls === 1) {
        assert.equal(
          documents.some((document) => document.includes("Muse Charm")),
          false,
        );
        return documents.map(() => 0.8);
      }
      assert.equal(
        documents.some((document) => document.includes("Muse Charm")),
        true,
      );
      return documents.map(() => 0.1);
    },
  });
  assert.equal(calls, 2);
  assert.equal(result.cutoff, PURPOSE_CUTOFF);
  assert.ok(result.cutoff > 0.2925622761249542);
  assert.ok(result.cutoff <= 0.32177603244781494);
  assert.equal(result.rest[0]?.via, "voyage");
  assert.equal(result.rest[0]?.score, 0.1);
});

test("fifth percentile uses only the scores it is given", () => {
  assert.equal(fifthPercentile([0, 1, 2, 3, 4]), 0.2);
  assert.equal(fifthPercentile([0.5]), 0.5);
});

test("a missing Voyage key and a malformed body fail closed", async () => {
  const previous = process.env.VOYAGE_API_KEY;
  delete process.env.VOYAGE_API_KEY;
  await assert.rejects(
    () => rerankWithVoyage(["a document"]),
    (error: unknown) => {
      assert.ok(error instanceof PurposeGateError);
      assert.equal(error.code, "missing_key");
      return true;
    },
  );
  if (previous === undefined) delete process.env.VOYAGE_API_KEY;
  else process.env.VOYAGE_API_KEY = previous;

  assert.throws(
    () => parseVoyageScores({ data: [{ index: 0, relevance_score: 0.2 }] }, 2),
    (error: unknown) => {
      assert.ok(error instanceof PurposeGateError);
      assert.equal(error.code, "malformed");
      return true;
    },
  );
  assert.deepEqual(
    parseVoyageScores(
      {
        data: [
          { index: 1, relevance_score: 0.2 },
          { index: 0, relevance_score: 0.9 },
        ],
      },
      2,
    ),
    [0.9, 0.2],
  );
});

test("the slice cache does not let a sale reuse a tutorial score", () => {
  const slice = JSON.parse(
    readFileSync(new URL("../../proof/purpose-slice.json", import.meta.url), "utf8"),
  ) as Array<{
    id: string;
    url: string;
    title: string;
    summary: string;
    subset: string;
    desk: string;
    agreed: boolean;
  }>;
  const desks: Record<string, { sourceName: string; kind: string }> = {
    pytorch: { sourceName: "PyTorch", kind: "blog" },
    hf: { sourceName: "Hugging Face Blog", kind: "blog" },
    simon: { sourceName: "Simon Willison", kind: "blog" },
    arxiv: { sourceName: "arXiv", kind: "blog" },
    lillog: { sourceName: "Lil'Log", kind: "blog" },
    yt: { sourceName: "YouTube", kind: "youtube" },
    ieee: { sourceName: "IEEE Spectrum", kind: "news" },
    engadget: { sourceName: "Engadget", kind: "news" },
    ars: { sourceName: "Ars Technica", kind: "news" },
    verge: { sourceName: "The Verge", kind: "news" },
  };
  const sides = slice.map((item) => {
    const desk = desks[item.desk];
    assert.ok(desk, item.desk);
    const host = new URL(item.url).hostname.toLowerCase();
    return {
      id: item.id,
      title: item.title,
      subset: item.subset,
      agreed: item.agreed,
      document: buildPurposeDocument({
        url: item.url,
        title: item.title,
        summary: item.summary,
        sourceName: desk.sourceName,
        host,
        kind: desk.kind,
      }),
    };
  });
  const report = measureSemanticCollisions({
    relevant: sides.filter((item) => item.agreed),
    sales: sides.filter((item) => item.subset === "G" || item.subset === "H"),
  });
  const muse = report.sales.find((pair) => pair.fromSubset === "H");
  assert.ok(muse);
  assert.equal(muse.hit, false);
  assert.ok(muse.cosine < SEMANTIC_MATCH_MIN);
  assert.equal(report.cacheKeepsSale, false);
  assert.equal(report.cacheDropsRelevant, false);
  assert.equal(report.nearCopyWouldHit, false);
  assert.ok(report.oneCharMax < SEMANTIC_MATCH_MIN);
  assert.ok(report.graftMax < SEMANTIC_MATCH_MIN);
  assert.ok(report.graftMax > report.crossMax!.cosine);
});

test("only a cached score at or above the cutoff is admitted", async () => {
  const cache = createMemoryPurposeCache();
  const demo: GateDocument = {
    itemId: "demo",
    url: "https://example.com/sample/course",
    title: "Sample course",
    summary: "A labeled sample.",
    sourceName: "Sample",
    host: "example.com",
    kind: "blog",
  };
  await assignScores([builder], { cache, rerank: async () => [0.9] });
  await assignScores([gadget], { cache, rerank: async () => [0.2] });
  const admitted = await selectAdmitted([builder, gadget, demo], cache, PURPOSE_CUTOFF);
  assert.equal(admitted.has(builder.itemId), true);
  assert.equal(admitted.has(gadget.itemId), false);
  assert.equal(admitted.has(demo.itemId), false);
});

test("a capped refresh saves the scores it finished and continues later", async () => {
  const cache = createMemoryPurposeCache();
  const docs: GateDocument[] = Array.from({ length: 9 }, (_, index) => ({
    itemId: `doc-${index}`,
    url: `https://pytorch.org/tutorials/${index}`,
    title: `Training note ${index}`,
    summary: `A distinct method ${index} for a builder to implement and measure.`,
    sourceName: "PyTorch",
    host: "pytorch.org",
    kind: "blog",
  }));
  let calls = 0;
  await assert.rejects(
    () =>
      assignScores(docs, {
        cache,
        maxRerankCalls: 1,
        rerank: async (documents) => {
          calls += 1;
          return documents.map(() => 0.5);
        },
      }),
    (error: unknown) => {
      assert.ok(error instanceof PurposeGateError);
      assert.equal(error.code, "deferred");
      return true;
    },
  );
  assert.equal(calls, 1);
  calls = 0;
  const finished = await assignScores(docs, {
    cache,
    rerank: async (documents) => {
      calls += 1;
      return documents.map(() => 0.4);
    },
  });
  assert.equal(calls, 1);
  assert.equal(finished.length, 9);
  assert.equal(finished.filter((row) => row.via === "exact").length, 8);
  assert.equal(finished.filter((row) => row.via === "voyage").length, 1);
  assert.equal(finished.find((row) => row.via === "voyage")?.score, 0.4);
});
