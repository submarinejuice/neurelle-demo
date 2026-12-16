import test from "node:test"; import assert from "node:assert/strict"; import { readFileSync } from "node:fs";
const read = f => readFileSync(new URL("../data/" + f, import.meta.url), "utf8"), X = JSON.parse(read("examples.json")), E = JSON.parse(read("embeddings.json"));
test("every claim has a quote and a page, and every citation has a source", () => {
  for (const p of X.papers) { assert.ok(p.abstract.length > 200, p.short); for (const c of p.claims) assert.ok(c.q.length > 20 && c.p > 0 && c.t); }
  for (const r of X.runs) { const n = new Set(r.sections.flatMap(s => s.items.flatMap(i => i[1]))); assert.deepEqual([...n].sort((a, b) => a - b), r.sources.map((_, i) => i + 1)); assert.ok(r.sources.every(s => s.url.startsWith("https://"))); }
});
test("the map and its matches point at real passages", () => {
  assert.equal(E.points.length, E.passages); assert.equal(X.papers.reduce((s, p) => s + p.passages, 0), E.passages);
  for (const p of E.points) { assert.ok(Math.abs(p[0]) <= 1 && Math.abs(p[1]) <= 1 && X.papers[p[2]] && p[5]); assert.ok(p[6].every(([j]) => E.points[j])); }
  for (const q of E.queries) { assert.ok(q.hits.length > 0); assert.ok(q.hits.every(([j, s], i) => E.points[j] && s <= 1 && (!i || q.hits[i - 1][1] >= s))); }
});
test("nothing private is in the examples", () => assert.doesNotMatch(read("examples.json") + read("embeddings.json"), /michelle|mchala|\/Users\/|\/home\/|def-krob|sub-CC|\S@\S+\.\w|\bthesis\b/i));
