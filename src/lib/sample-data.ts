import { createHash } from "node:crypto";
import type { ArticleItem } from "./types";

type SampleArticle = {
  source_id: string;
  url: string;
  title: string;
  summary: string;
  image_url: string;
  days_ago: number;
  engagement_score: number | null;
};

const SAMPLES: SampleArticle[] = [
  {
    source_id: "src-simonw",
    url: "https://example.com/sample/context-engineering-patterns",
    title: "Context engineering patterns for long-running LLM agents",
    summary:
      "A practical look at how teams structure retrieval, memory, and tool results so models stay grounded across multi-step tasks.",
    image_url:
      "https://images.unsplash.com/photo-1677442136019-21780ecad995?auto=format&fit=crop&w=1200&q=80",
    days_ago: 1,
    engagement_score: 0.91,
  },
  {
    source_id: "src-latent",
    url: "https://example.com/sample/semantic-layer-ai",
    title: "Why the semantic layer is becoming AI infrastructure",
    summary:
      "Analysts argue that governed metrics and embeddings together make LLM answers trustworthy for enterprise data questions.",
    image_url:
      "https://images.unsplash.com/photo-1555949963-aa79dcee981c?auto=format&fit=crop&w=1200&q=80",
    days_ago: 2,
    engagement_score: 0.78,
  },
  {
    source_id: "src-mit-tr",
    url: "https://example.com/sample/llm-eval-reality",
    title: "LLM evaluation is leaving the leaderboard era",
    summary:
      "New research covers task-specific evals, contamination checks, and why public AI benchmarks increasingly mislead buyers.",
    image_url:
      "https://images.unsplash.com/photo-1620712943543-bcc4688e7485?auto=format&fit=crop&w=1200&q=80",
    days_ago: 2,
    engagement_score: 0.84,
  },
  {
    source_id: "src-ars",
    url: "https://example.com/sample/retrieval-vs-memory",
    title: "Retrieval vs memory: competing bets in agent design",
    summary:
      "Independent analysis of how AI labs trade off vector search, scratchpads, and long-context windows for agent reliability.",
    image_url:
      "https://images.unsplash.com/photo-1518770660439-4636190af475?auto=format&fit=crop&w=1200&q=80",
    days_ago: 3,
    engagement_score: 0.73,
  },
  {
    source_id: "src-techcrunch-ai",
    url: "https://example.com/sample/open-source-llm-wave",
    title: "Open-source LLMs keep closing the gap on closed models",
    summary:
      "Coverage of recent open weights releases and what independent benchmarks say about quality for coding and RAG workloads.",
    image_url:
      "https://images.unsplash.com/photo-1485827404703-89b55fcc595e?auto=format&fit=crop&w=1200&q=80",
    days_ago: 4,
    engagement_score: 0.88,
  },
  {
    source_id: "src-huggingface",
    url: "https://example.com/sample/embedding-model-guide",
    title: "A practitioner’s guide to choosing embedding models in 2026",
    summary:
      "Tutorial covering multilingual retrieval, Matryoshka dimensions, and when smaller embedding models beat larger ones.",
    image_url:
      "https://images.unsplash.com/photo-1558494949-ef010cbdcc31?auto=format&fit=crop&w=1200&q=80",
    days_ago: 5,
    engagement_score: 0.69,
  },
  {
    source_id: "src-ieee",
    url: "https://example.com/sample/context-windows-myth",
    title: "Long context windows are not a free lunch for AI apps",
    summary:
      "Engineering deep dive into latency, attention dilution, and why context engineering still matters with 1M-token models.",
    image_url:
      "https://images.unsplash.com/photo-1504639725590-34d0984388bd?auto=format&fit=crop&w=1200&q=80",
    days_ago: 6,
    engagement_score: 0.66,
  },
  {
    source_id: "src-verge-ai",
    url: "https://example.com/sample/ai-coding-assistants",
    title: "How AI coding assistants are changing code review culture",
    summary:
      "News analysis of teams adopting LLM assistants and the new norms around generated diffs, tests, and semantic search.",
    image_url:
      "https://images.unsplash.com/photo-1555066931-4365d14bab8c?auto=format&fit=crop&w=1200&q=80",
    days_ago: 7,
    engagement_score: 0.8,
  },
  {
    source_id: "src-lilian",
    url: "https://example.com/sample/agent-memory-survey",
    title: "Survey: memory architectures for LLM agents",
    summary:
      "Technical survey of episodic, semantic, and procedural memory designs used in modern agent frameworks.",
    image_url:
      "https://images.unsplash.com/photo-1635070041078-e363dbe005cb?auto=format&fit=crop&w=1200&q=80",
    days_ago: 8,
    engagement_score: null,
  },
  {
    source_id: "src-register",
    url: "https://example.com/sample/rag-security",
    title: "RAG systems face a new wave of prompt injection research",
    summary:
      "Security reporters summarize independent papers on poisoned retrieval corpora and defenses for production AI stacks.",
    image_url:
      "https://images.unsplash.com/photo-1563986768609-322da13575f3?auto=format&fit=crop&w=1200&q=80",
    days_ago: 9,
    engagement_score: 0.61,
  },
  {
    source_id: "src-simonw",
    url: "https://example.com/sample/tool-use-traces",
    title: "Debugging LLM tool use with structured traces",
    summary:
      "Blog walkthrough of capturing tool calls, observations, and context packs so AI agent failures become inspectable.",
    image_url:
      "https://images.unsplash.com/photo-1550751827-4bd374c3f58b?auto=format&fit=crop&w=1200&q=80",
    days_ago: 10,
    engagement_score: 0.7,
  },
  {
    source_id: "src-mit-tr",
    url: "https://example.com/sample/enterprise-semantic-ai",
    title: "Enterprises stitch semantic layers into AI copilots",
    summary:
      "How companies connect governed business metrics to LLM interfaces without letting models invent KPIs.",
    image_url:
      "https://images.unsplash.com/photo-1460925895917-afdab827c52f?auto=format&fit=crop&w=1200&q=80",
    days_ago: 12,
    engagement_score: 0.74,
  },
  {
    source_id: "src-ars",
    url: "https://example.com/sample/multimodal-context",
    title: "Multimodal context packing for document-heavy AI workflows",
    summary:
      "Researchers and practitioners share techniques for mixing charts, PDFs, and text into coherent model context.",
    image_url:
      "https://images.unsplash.com/photo-1551288049-bebda4e38f71?auto=format&fit=crop&w=1200&q=80",
    days_ago: 14,
    engagement_score: 0.58,
  },
  {
    source_id: "src-latent",
    url: "https://example.com/sample/eval-driven-dev",
    title: "Eval-driven development is the new AI product loop",
    summary:
      "A field guide to shipping LLM features with offline suites, online judges, and tight context iteration cycles.",
    image_url:
      "https://images.unsplash.com/photo-1516321318423-f06f85e504b3?auto=format&fit=crop&w=1200&q=80",
    days_ago: 16,
    engagement_score: 0.77,
  },
  {
    source_id: "src-huggingface",
    url: "https://example.com/sample/fine-tune-vs-rag",
    title: "Fine-tuning vs RAG: choosing levers for domain AI",
    summary:
      "Tutorial contrasting when to adapt weights versus investing in retrieval quality and context engineering.",
    image_url:
      "https://images.unsplash.com/photo-1526374965328-7f61d4dc18c5?auto=format&fit=crop&w=1200&q=80",
    days_ago: 18,
    engagement_score: 0.64,
  },
  {
    source_id: "src-techcrunch-ai",
    url: "https://example.com/sample/ai-infra-spend",
    title: "AI infra spending shifts toward inference and context stores",
    summary:
      "News roundup on how startups allocate budget between training clusters, vector databases, and semantic caches.",
    image_url:
      "https://images.unsplash.com/photo-1451187580459-43490279c0fa?auto=format&fit=crop&w=1200&q=80",
    days_ago: 20,
    engagement_score: 0.71,
  },
  {
    source_id: "src-ieee",
    url: "https://example.com/sample/on-device-llm",
    title: "On-device LLMs force a rethink of context budgets",
    summary:
      "Hardware-aware reporting on mobile AI models and the compression tricks used to keep prompts tiny and useful.",
    image_url:
      "https://images.unsplash.com/photo-1512941937669-90a1b58e7e9c?auto=format&fit=crop&w=1200&q=80",
    days_ago: 22,
    engagement_score: null,
  },
  {
    source_id: "src-simonw",
    url: "https://example.com/sample/sqlite-vector",
    title: "SQLite + vectors as a humble semantic layer",
    summary:
      "Experiment notes on embedding rows beside relational data for local-first AI search without a separate cluster.",
    image_url:
      "https://images.unsplash.com/photo-1544197150-b99a580bb7a2?auto=format&fit=crop&w=1200&q=80",
    days_ago: 24,
    engagement_score: 0.67,
  },
  {
    source_id: "src-verge-ai",
    url: "https://example.com/sample/ai-newsroom-tools",
    title: "Newsrooms test AI drafting with human context packs",
    summary:
      "How journalism teams assemble source packs and style constraints before letting models draft secondary copy.",
    image_url:
      "https://images.unsplash.com/photo-1504711434869-874a171c889f?auto=format&fit=crop&w=1200&q=80",
    days_ago: 26,
    engagement_score: 0.55,
  },
  {
    source_id: "src-lilian",
    url: "https://example.com/sample/attention-sinks",
    title: "Attention sinks and the mechanics of long-context LLMs",
    summary:
      "Explainer on recent papers describing how models allocate attention across sprawling prompts and tool transcripts.",
    image_url:
      "https://images.unsplash.com/photo-1639322537504-6427a16b0a33?auto=format&fit=crop&w=1200&q=80",
    days_ago: 28,
    engagement_score: 0.6,
  },
];

const YOUTUBE_SAMPLES: SampleArticle[] = [
  {
    source_id: "src-yt-andrej",
    url: "https://www.youtube.com/watch?v=zjkBMFhNj_g",
    title: "Intro to Large Language Models (sample)",
    summary:
      "Sample YouTube item: a walkthrough of how LLMs work and why context windows shape agent design.",
    image_url: "https://i.ytimg.com/vi/zjkBMFhNj_g/hqdefault.jpg",
    days_ago: 3,
    engagement_score: 0.93,
  },
  {
    source_id: "src-yt-two-minute-papers",
    url: "https://www.youtube.com/watch?v=sample-context-eng",
    title: "Context engineering tricks that actually stick (sample)",
    summary:
      "Sample video summarizing retrieval packing, memory slots, and eval loops for production AI apps.",
    image_url: "https://i.ytimg.com/vi/zjkBMFhNj_g/hqdefault.jpg",
    days_ago: 6,
    engagement_score: 0.81,
  },
  {
    source_id: "src-yt-ai-explained",
    url: "https://www.youtube.com/watch?v=sample-semantic-layer",
    title: "Semantic layers meet LLM copilots (sample)",
    summary:
      "Sample explainer on governed metrics as grounding context for enterprise AI assistants.",
    image_url: "https://i.ytimg.com/vi/zjkBMFhNj_g/hqdefault.jpg",
    days_ago: 11,
    engagement_score: 0.76,
  },
];

const LINKEDIN_SAMPLES: SampleArticle[] = [
  {
    source_id: "src-linkedin-radar",
    url: "https://example.com/sample/linkedin/context-packs",
    title: "Practitioners are shipping “context packs” with every AI feature",
    summary:
      "Sample LinkedIn post on packaging retrieval, style rules, and tool schemas so LLM features stay reviewable.",
    image_url:
      "https://images.unsplash.com/photo-1611944212129-29977ae1398c?auto=format&fit=crop&w=1200&q=80",
    days_ago: 2,
    engagement_score: 0.72,
  },
  {
    source_id: "src-linkedin-radar",
    url: "https://example.com/sample/linkedin/semantic-metrics",
    title: "Your semantic layer is the missing eval fixture for AI copilots",
    summary:
      "Sample LinkedIn take on wiring metric definitions into prompt context instead of letting models invent KPIs.",
    image_url:
      "https://images.unsplash.com/photo-1611162617474-5b21e879e113?auto=format&fit=crop&w=1200&q=80",
    days_ago: 5,
    engagement_score: 0.68,
  },
  {
    source_id: "src-linkedin-radar",
    url: "https://example.com/sample/linkedin/agent-memory",
    title: "Agent memory is becoming a product surface, not a research demo",
    summary:
      "Sample LinkedIn thread summarizing how teams expose memory traces to users for trust and debugging.",
    image_url:
      "https://images.unsplash.com/photo-1611224920151-3b0c9b5c0d4a?auto=format&fit=crop&w=1200&q=80",
    days_ago: 9,
    engagement_score: 0.64,
  },
];

function toItems(samples: SampleArticle[], now: number): ArticleItem[] {
  return samples.map((s) => {
    const published = new Date(now - s.days_ago * 86_400_000).toISOString();
    const content_hash = createHash("sha256")
      .update(`${s.url}|${s.title}`)
      .digest("hex")
      .slice(0, 24);
    return {
      id: `sample-${content_hash}`,
      source_id: s.source_id,
      url: s.url,
      title: s.title,
      summary: s.summary,
      image_url: s.image_url,
      published_at: published,
      engagement_score: s.engagement_score,
      is_vendor: false,
      vendor_penalty: 0,
      content_hash,
      embedding: null,
    };
  });
}

export function buildSampleYoutubeItems(now = Date.now()): ArticleItem[] {
  return toItems(YOUTUBE_SAMPLES, now);
}

export function buildSampleLinkedInItems(now = Date.now()): ArticleItem[] {
  return toItems(LINKEDIN_SAMPLES, now);
}

export function buildSampleItems(now = Date.now()): ArticleItem[] {
  return [
    ...toItems(SAMPLES, now),
    ...buildSampleYoutubeItems(now),
    ...buildSampleLinkedInItems(now),
  ];
}
