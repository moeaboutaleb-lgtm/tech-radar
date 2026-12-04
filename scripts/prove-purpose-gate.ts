import { writeFileSync } from "node:fs";
import { createMemoryPurposeCache, measureSemanticCollisions } from "../src/lib/purpose-cache";
import { scorePositivesThenRest, type GateDocument } from "../src/lib/purpose-gate";
import {
  INSTRUCTION_VERSION,
  PURPOSE_CUTOFF,
  PURPOSE_INSTRUCTION,
  PurposeGateError,
  RERANK_MODEL_ID,
  buildPurposeDocument,
  purposeQueryText,
} from "../src/lib/purpose";
import { rerankWithVoyage, voyageConfigured } from "../src/lib/rerank";
import slice from "../proof/purpose-slice.json";

const DESKS: Record<string, { sourceName: string; kind: string }> = {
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

type SliceItem = {
  id: string;
  url: string;
  title: string;
  summary: string;
  subset: string;
  desk: string;
  role: string;
  agreed: boolean;
};

const items = (slice as SliceItem[]).map((item) => {
  const desk = DESKS[item.desk];
  if (!desk) throw new Error(`Unknown desk ${item.desk}`);
  const host = new URL(item.url).hostname.toLowerCase();
  const document = buildPurposeDocument({
    url: item.url,
    title: item.title,
    summary: item.summary,
    sourceName: desk.sourceName,
    host,
    kind: desk.kind,
  });
  const gate: GateDocument = {
    itemId: item.id,
    url: item.url,
    title: item.title,
    summary: item.summary,
    sourceName: desk.sourceName,
    host,
    kind: desk.kind,
  };
  return { ...item, host, document, gate };
});

const relevant = items.filter((item) => item.agreed);
const sales = items.filter((item) => item.subset === "G" || item.subset === "H");
const report = measureSemanticCollisions({
  relevant: relevant.map(side),
  sales: sales.map(side),
});

const collision = report.cacheKeepsSale || report.cacheDropsRelevant || report.nearCopyWouldHit;

void writeProof();

async function writeProof(): Promise<void> {
const voyage = await voyageResult();

const result = {
  instructionVersion: INSTRUCTION_VERSION,
  modelId: RERANK_MODEL_ID,
  queryStartsWithInstruction: purposeQueryText().startsWith(PURPOSE_INSTRUCTION),
  keywordFilter: false,
  semanticCache: {
    hitRule:
      "Exact fingerprint of normalized URL, title, summary, source name, and host, keyed with the instruction version, rerank model, and cache space. Otherwise cosine of character 5-gram vectors of the rerank document, in that same key. A semantic hit is cosine >= 0.999. Below that the cache misses and the reranker scores the document again.",
    ...report,
    sales: report.sales.map(roundPair),
    crossMax: report.crossMax ? roundPair(report.crossMax) : null,
    reverseMax: report.reverseMax ? roundPair(report.reverseMax) : null,
  },
  voyage,
};

writeFileSync("proof/purpose-gate-result.json", JSON.stringify(result, null, 2) + "\n");

const muse = report.sales.find((pair) => pair.fromSubset === "H");
console.log(
  JSON.stringify(
    {
      threshold: report.semanticMatchMin,
      museCosine: muse ? Number(muse.cosine.toFixed(4)) : null,
      museHit: muse?.hit ?? null,
      museNeighbor: muse?.toTitle ?? null,
      cacheKeepsSale: report.cacheKeepsSale,
      cacheDropsRelevant: report.cacheDropsRelevant,
      nearCopyWouldHit: report.nearCopyWouldHit,
      graftMax: Number(report.graftMax.toFixed(4)),
      oneCharMax: Number(report.oneCharMax.toFixed(4)),
      voyageCalled: (voyage.called as boolean) ?? false,
      museDropsWithoutDroppingRelevant: voyage.museDropsWithoutDroppingRelevant,
    },
    null,
    2,
  ),
);

if (collision) process.exit(1);
}

async function voyageResult(): Promise<Record<string, unknown>> {
  if (!voyageConfigured()) {
    return {
      called: false,
      modelId: RERANK_MODEL_ID,
      cutoff: PURPOSE_CUTOFF,
      museDropsWithoutDroppingRelevant: null,
      note: "VOYAGE_API_KEY unset. No rerank score was invented. Fail closed drops live items with no score, including builder posts and Muse Charm, so this is not a separated slice.",
    };
  }
  try {
    const scored = await scorePositivesThenRest(
      relevant.map((item) => item.gate),
      sales.map((item) => item.gate),
      { cache: createMemoryPurposeCache(), rerank: rerankWithVoyage },
    );
    const byId = new Map(
      [...scored.positives, ...scored.rest].map((row) => [row.itemId, row]),
    );
    const keptRelevant = relevant.filter(
      (item) => (byId.get(item.id)?.score ?? Number.NEGATIVE_INFINITY) >= scored.cutoff,
    );
    const droppedSales = sales.filter(
      (item) => (byId.get(item.id)?.score ?? Number.POSITIVE_INFINITY) < scored.cutoff,
    );
    const muse = sales.find((item) => item.subset === "H");
    const museScore = muse ? (byId.get(muse.id)?.score ?? null) : null;
    const museDrops = museScore != null && museScore < scored.cutoff;
    const relevantStay = keptRelevant.length === relevant.length;
    return {
      called: true,
      modelId: RERANK_MODEL_ID,
      cutoff: scored.cutoff,
      relevantKept: `${keptRelevant.length}/${relevant.length}`,
      salesDropped: `${droppedSales.length}/${sales.length}`,
      museScore,
      museDrops,
      relevantStay,
      museDropsWithoutDroppingRelevant:
        museDrops && relevantStay && droppedSales.length === sales.length,
      bySubset: subsetCounts(relevant, sales, byId, scored.cutoff),
      scores: items.map((item) => ({
        id: item.id,
        subset: item.subset,
        title: item.title,
        score: byId.get(item.id)?.score ?? null,
        via: byId.get(item.id)?.via ?? null,
        keep:
          byId.get(item.id)?.score == null
            ? null
            : byId.get(item.id)!.score >= scored.cutoff,
      })),
    };
  } catch (error) {
    const code = error instanceof PurposeGateError ? error.code : "provider";
    return {
      called: false,
      modelId: RERANK_MODEL_ID,
      cutoff: null,
      museDropsWithoutDroppingRelevant: null,
      note: `Voyage rerank-3 failed (${code}). No keyword score was substituted.`,
    };
  }
}

function side(item: (typeof items)[number]) {
  return {
    id: item.id,
    title: item.title,
    subset: item.subset,
    document: item.document,
  };
}

function roundPair(pair: NonNullable<typeof report.crossMax>) {
  return { ...pair, cosine: Number(pair.cosine.toFixed(4)) };
}

function subsetCounts(
  relevantRows: typeof relevant,
  saleRows: typeof sales,
  byId: Map<string, { score: number }>,
  cutoff: number,
) {
  const groups = new Map<string, { kept: number; n: number }>();
  for (const item of [...relevantRows, ...saleRows]) {
    const group = groups.get(item.subset) ?? { kept: 0, n: 0 };
    group.n += 1;
    const score = byId.get(item.id)?.score;
    if (score != null && score >= cutoff) group.kept += 1;
    groups.set(item.subset, group);
  }
  return Object.fromEntries(groups);
}
