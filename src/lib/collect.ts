import { createHash } from "node:crypto";
import { sql } from "./db";
import { embedInChunks } from "./ingestion";
import type { SearchHit } from "./search";
import { SEARCH_SOURCES } from "./sources";
import { isSweepDue, requireSearchKeys, sweepTag, sweepWindow, type TagSweep } from "./sweep";
import { vendorSignal } from "./vendor";
import { WINDOW_DAYS } from "./window";

const TAG_CONCURRENCY = 4;

/**
 * Search each feed tag that is due (or every tag when forced) and save what
 * it finds into the 30-day store. Throws SearchKeyError before any call when
 * a search key is missing. Returns a short note for the refresh line.
 */
export async function sweepTags(
  tags: string[],
  options: { force: boolean; now?: Date },
): Promise<string> {
  const unique = [...new Set(tags)];
  if (unique.length === 0) return "No feed tags to search.";
  requireSearchKeys();
  const now = options.now ?? new Date();
  const rows = await sql<{ tag: string; swept_at: string }>(
    `select tag, swept_at::text as swept_at from tag_sweeps where tag = any($1::text[])`,
    [unique],
  );
  const last = new Map(rows.map((row) => [row.tag, new Date(row.swept_at)]));
  const due = unique.filter(
    (tag) => options.force || isSweepDue(last.get(tag) ?? null, now),
  );
  if (due.length === 0) return `All ${unique.length} tags were searched in the last day.`;

  const results: TagSweep[] = [];
  for (let start = 0; start < due.length; start += TAG_CONCURRENCY) {
    const batch = due.slice(start, start + TAG_CONCURRENCY);
    const swept = await Promise.all(
      batch.map((tag) => sweepTag(tag, sweepWindow(last.get(tag) ?? null, now), { now })),
    );
    for (const sweep of swept) {
      await saveSweep(sweep);
      if (sweep.errors.length === 0) {
        await sql(
          `insert into tag_sweeps (tag, swept_at) values ($1, $2::timestamptz)
           on conflict (tag) do update set swept_at = excluded.swept_at`,
          [sweep.tag, now.toISOString()],
        );
      }
      results.push(sweep);
    }
  }
  await embedMissing();
  return sweepNote(results, unique.length);
}

async function saveSweep(sweep: TagSweep): Promise<void> {
  for (const hit of sweep.hits) {
    const id = await saveHit(hit);
    await sql(
      `insert into item_tags (item_id, tag) values ($1, $2) on conflict do nothing`,
      [id, sweep.tag],
    );
  }
}

async function saveHit(hit: SearchHit & { published_at: string }): Promise<string> {
  const vendor = vendorSignal(hit.url);
  const contentHash = createHash("sha256")
    .update(`${hit.url}|${hit.title}`)
    .digest("hex")
    .slice(0, 24);
  const rows = await sql<{ id: string }>(
    `insert into items (
       id, source_id, url, title, summary, image_url, published_at,
       engagement_score, is_vendor, vendor_penalty, content_hash, embedding,
       publisher, kind
     ) values ($1,$2,$3,$4,$5,$6,$7::timestamptz,null,$8,$9,$10,null,$11,$12)
     on conflict (url) do update set
       title = excluded.title,
       summary = excluded.summary,
       image_url = coalesce(excluded.image_url, items.image_url),
       published_at = excluded.published_at,
       is_vendor = excluded.is_vendor,
       vendor_penalty = excluded.vendor_penalty,
       content_hash = excluded.content_hash,
       publisher = excluded.publisher,
       kind = excluded.kind,
       embedding = case
         when items.title = excluded.title and items.summary = excluded.summary
         then items.embedding
         else null
       end
     returning id`,
    [
      `item-${contentHash}`,
      SEARCH_SOURCES[hit.provider].id,
      hit.url,
      hit.title,
      hit.summary,
      hit.image_url,
      hit.published_at,
      vendor.isVendor,
      vendor.penalty,
      contentHash,
      hit.publisher,
      hit.kind,
    ],
  );
  return rows[0]!.id;
}

async function embedMissing(): Promise<void> {
  const cutoff = new Date(Date.now() - WINDOW_DAYS * 86_400_000).toISOString();
  const rows = await sql<{ id: string; title: string; summary: string }>(
    `select id, title, summary from items
     where embedding is null and published_at >= $1::timestamptz`,
    [cutoff],
  );
  if (rows.length === 0) return;
  const vectors = await embedInChunks(rows.map((row) => `${row.title}\n${row.summary}`));
  for (let index = 0; index < rows.length; index += 1) {
    const vector = vectors[index];
    if (!vector) continue;
    await sql(`update items set embedding = $2::jsonb where id = $1`, [
      rows[index]!.id,
      JSON.stringify(vector),
    ]);
  }
}

function sweepNote(results: TagSweep[], tagCount: number): string {
  const found = results.reduce((sum, row) => sum + row.found, 0);
  const kept = results.reduce((sum, row) => sum + row.hits.length, 0);
  const undated = results.reduce((sum, row) => sum + row.undated, 0);
  const x = results.reduce((sum, row) => sum + row.xDropped, 0);
  const changelogs = results.reduce((sum, row) => sum + row.changelogDropped, 0);
  const errors = [...new Set(results.flatMap((row) => row.errors))];
  const parts = [
    `Searched ${results.length} of ${tagCount} tags: ${found} results, ${kept} posts in the 30-day window.`,
  ];
  if (undated > 0) parts.push(`${undated} without a date were left out.`);
  if (x > 0) parts.push(`${x} X/Twitter links were left out.`);
  if (changelogs > 0) parts.push(`${changelogs} vendor changelog pages were left out.`);
  if (errors.length > 0) {
    parts.push(`${errors.join(" ")} Those tags are searched again on the next refresh.`);
  }
  return parts.join(" ");
}
