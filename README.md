# Aboutaleb

Private desk. Tech Radar is its own page of live posts. Cursor spend and API-model spend are separate readings. Everyday spending stays a labeled sample until a bank is connected.

Threads that already exist stay. Their tags can be edited on the thread page.

## Features

- Tag-wide search across any publisher: Brave web, news, and video; public LinkedIn posts that Brave has indexed; the YouTube Data API; GDELT news (free, no key). No X/Twitter
- Opening the hub searches a tag once its last search is a day old. Brave searches one day per query: the past-day filter for the latest 24 hours, and each missed day (or the 30 days of a new tag) as its own query. The next page is fetched only while the last came back full of results from that day, up to 10 pages
- GDELT runs one query per tag per sweep (30 days for a new tag). YouTube spends its 100-searches-a-day quota a page at a time across tags and names any tag it cut short in the refresh note
- Manual Refresh searches tags not yet searched today (Pacific) and only re-scores the rest. A refresh stops starting searches after 150 seconds; the rest continues on the next refresh
- Each thread scores only the posts its own tags found. Admission is Voyage `rerank-3` purpose-v2 alone; no keyword filter or count cap before the gate
- Vendor changelog pages and results without a date are left out before the gate and counted in the refresh note
- Hybrid keyword + semantic fit orders admitted posts; Top (~40) and All views
- Cached open with background refresh, plus manual Refresh
- Seeded thread: **AI & Context** (`ai`, `llm`, `semantic layer`, `context engineering`)

## Local

```bash
env -u DATABASE_URL npm run dev
```

## Secrets

- `OPENAI_API_KEY` — embeddings for semantic matching (optional; local fallback exists)
- `OPENAI_ADMIN_KEY` — organization cost report for the API-model reading (optional; a project key is not enough)
- `BRAVE_SEARCH_API_KEY` — Brave Search API (web, news, video). Required: without it a refresh stops, keeps the current feed, and names the key
- `YOUTUBE_API_KEY` — YouTube Data API search. Required, same as Brave
- `VOYAGE_API_KEY` — Voyage `rerank-3` purpose gate, on a billed key (no free-tier pacing). Voyage has no usage API, so it does not fill the spend figure
- `TEAM_USAGE_KEY` — Cursor team API key for product spend and Grok Bot status. `CURSOR_API_KEY` is also read locally; the published app cannot bind a `CURSOR_` name
- `XAI_API_KEY` — Grok chat. xAI does not publish a spend API
- `ANTHROPIC_API_KEY` — Anthropic organization cost report, when the key can read it
