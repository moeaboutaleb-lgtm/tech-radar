# Aboutaleb

Private desk. Tech Radar is its own page of live posts. Cursor spend and API-model spend are separate readings. Everyday spending stays a labeled sample until a bank is connected.

Threads that already exist stay. Their tags can be edited on the thread page.

## Features

- Hybrid keyword + semantic tag matching
- RSS news + blogs (no X/Twitter)
- Vendor changelog exclusion / downranking
- Engagement/authority ranking with Top (~40) and All views
- Hard 30-day retention
- Cached open + manual Refresh
- Seeded thread: **AI & Context** (`ai`, `llm`, `semantic layer`, `context engineering`)
- Sample data fallback when live feeds / `OPENAI_API_KEY` are unavailable

## Local

```bash
env -u DATABASE_URL npm run dev
```

## Secrets

- `OPENAI_API_KEY` — embeddings for semantic matching (optional; local fallback exists)
- `OPENAI_ADMIN_KEY` — organization cost report for the API-model reading (optional; a project key is not enough)
- `VOYAGE_API_KEY` — Voyage `rerank-3` purpose gate. Voyage has no usage API, so it does not fill the spend figure
- `TEAM_USAGE_KEY` — Cursor team API key for product spend and Grok Bot status. `CURSOR_API_KEY` is also read locally; the published app cannot bind a `CURSOR_` name
- `XAI_API_KEY` — Grok chat. xAI does not publish a spend API
- `ANTHROPIC_API_KEY` — Anthropic organization cost report, when the key can read it
- `YOUTUBE_API_KEY` — optional YouTube Data API search enrichment (channel Atom feeds work without it)
- `LINKEDIN_ACCESS_TOKEN` — reserved for a later official LinkedIn client (v1 uses labeled sample LinkedIn placeholders)
- `LINKEDIN_ORG_ID` — optional org context for a later LinkedIn client
