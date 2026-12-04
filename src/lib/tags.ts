const MAX_TAGS = 12;
const MAX_LEN = 48;

/** Trim, lowercase, and dedupe. Drop anything that is not a short label. */
export function normalizeTags(input: readonly string[]): string[] {
  const seen = new Set<string>();
  const tags: string[] = [];
  for (const raw of input) {
    const tag = raw.trim().toLowerCase().replace(/\s+/g, " ");
    if (!tag || tag.length > MAX_LEN) continue;
    if (!/^[\p{L}\p{N}][\p{L}\p{N} .+#-]{0,47}$/u.test(tag)) continue;
    if (seen.has(tag)) continue;
    seen.add(tag);
    tags.push(tag);
    if (tags.length >= MAX_TAGS) break;
  }
  return tags;
}
