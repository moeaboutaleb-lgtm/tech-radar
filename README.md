# Tech Radar

Private Cursor app that aggregates third-party tech news and blogs into tag-based threads.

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
- `YOUTUBE_API_KEY` — optional YouTube Data API search enrichment (channel Atom feeds work without it)
- `LINKEDIN_ACCESS_TOKEN` — reserved for a later official LinkedIn client (v1 uses labeled sample LinkedIn placeholders)
- `LINKEDIN_ORG_ID` — optional org context for a later LinkedIn client
