import type { Issue, RawIssue } from "./types.ts";

/** Find the n-th (1-based) occurrence of `needle` in `text`; -1 if absent. */
export function nthIndexOf(text: string, needle: string, n: number): number {
  if (!needle) return -1;
  let idx = -1;
  for (let i = 0; i < Math.max(1, n); i++) {
    idx = text.indexOf(needle, idx + 1);
    if (idx === -1) return -1;
  }
  return idx;
}

/**
 * Turn model issues into offset ranges. Falls back to the first occurrence when the
 * requested occurrence does not exist, drops issues whose text is not found or that are
 * no-ops, and removes overlaps (first one wins).
 */
export function locateIssues(text: string, raw: RawIssue[]): Issue[] {
  const out: Issue[] = [];
  for (const r of raw) {
    if (!r.original || r.original === r.replacement) continue;
    let start = nthIndexOf(text, r.original, r.occurrence || 1);
    if (start === -1) start = text.indexOf(r.original);
    if (start === -1) continue;
    const end = start + r.original.length;
    if (out.some((o) => start < o.end && end > o.start)) continue;
    out.push({ ...r, start, end, id: `${start}:${end}:${r.replacement}` });
  }
  return out.sort((a, b) => a.start - b.start);
}

/** Shift issues after an edit at [start,end) that was replaced by text of length newLen. */
export function shiftIssues(issues: Issue[], start: number, end: number, newLen: number): Issue[] {
  const delta = newLen - (end - start);
  return issues
    .filter((i) => i.end <= start || i.start >= end)
    .map((i) => (i.start >= end ? { ...i, start: i.start + delta, end: i.end + delta } : i));
}

/** Cheap stable hash for caching results per text. */
export function hash(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36) + ":" + s.length;
}
