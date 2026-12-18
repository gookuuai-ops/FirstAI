import { test } from "node:test";
import assert from "node:assert/strict";
import { hash, locateIssues, nthIndexOf, shiftIssues } from "../src/shared/locate.ts";
import type { RawIssue } from "../src/shared/types.ts";

const raw = (original: string, replacement: string, occurrence = 1): RawIssue => ({
  original, replacement, occurrence, category: "spelling", explanation: "",
});

test("nthIndexOf finds the requested occurrence", () => {
  assert.equal(nthIndexOf("a teh b teh", "teh", 1), 2);
  assert.equal(nthIndexOf("a teh b teh", "teh", 2), 8);
  assert.equal(nthIndexOf("a teh b teh", "teh", 3), -1);
});

test("locateIssues resolves offsets, uses occurrence, drops missing, no-op and overlapping issues", () => {
  const text = "I recieve teh mail and teh box.";
  const issues = locateIssues(text, [
    raw("teh", "the", 2),
    raw("recieve", "receive"),
    raw("missing", "x"),
    raw("same", "same"),
    raw("recieve teh", "receive the"), // overlaps the first two
  ]);
  assert.deepEqual(issues.map((i) => [i.start, i.end, i.replacement]), [[2, 9, "receive"], [23, 26, "the"]]);
});

test("locateIssues falls back to the first occurrence when occurrence is out of range", () => {
  const [i] = locateIssues("teh end", [raw("teh", "the", 5)]);
  assert.equal(i.start, 0);
});

test("locateIssues works on Mongolian Cyrillic", () => {
  const text = "Би өнөөдөр сургуульд явсан. Би маргааш сургуульд явна.";
  const [i] = locateIssues(text, [raw("сургуульд", "сургууль руу", 2)]);
  assert.equal(text.slice(i.start, i.end), "сургуульд");
  assert.ok(i.start > text.indexOf("маргааш"));
});

test("shiftIssues moves later issues and drops overlapping ones", () => {
  const text = "teh cat teh dog";
  const issues = locateIssues(text, [raw("teh", "the", 1), raw("teh", "the", 2)]);
  const after = shiftIssues(issues, 0, 3, "these".length);
  assert.equal(after.length, 1);
  assert.equal(after[0].start, 10);
});

test("hash is stable and length-aware", () => {
  assert.equal(hash("abc"), hash("abc"));
  assert.notEqual(hash("abc"), hash("abd"));
});
