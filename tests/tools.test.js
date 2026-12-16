import test from "node:test"; import assert from "node:assert/strict";
import { parseWhen } from "../js/when.js"; import { layout } from "../js/graph.js"; import { sentences, terms, finding } from "../js/papers.js";
const now = new Date(2026, 11, 15, 9, 0), at = s => { const r = parseWhen(s, now), d = r.date; return [r.title, d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours(), d.getMinutes()]; };   // a Tuesday
test("dates in plain English", () => {
  assert.deepEqual(at("design review next Friday at 2pm"), ["design review", 2026, 12, 25, 14, 0]);
  assert.deepEqual(at("call the lab Friday at 9:30 am"), ["call the lab", 2026, 12, 18, 9, 30]);
  assert.deepEqual(at("draft due next Monday"), ["draft due", 2026, 12, 21, 0, 0]);
  assert.deepEqual(at("poster in 2 weeks"), ["poster", 2026, 12, 29, 0, 0]);
  assert.deepEqual(at("thesis meeting Jan 8 at 10am"), ["thesis meeting", 2027, 1, 8, 10, 0]);
  assert.deepEqual(at("submit tomorrow"), ["submit", 2026, 12, 16, 0, 0]);
  assert.equal(parseWhen("think about it", now), null); assert.equal(parseWhen("x on 2026-02-31", now), null);
});
test("graph layout stays in the frame", () => { const { p, E } = layout([{ id: "a" }, { id: "b" }, { id: "c" }], [["a", "b"], ["a", "zz"]], 600, 400); assert.equal(E.length, 1); assert.ok(p.every(q => q.x >= 60 && q.x <= 540 && q.y >= 18 && q.y <= 374)); });
test("sentences keep decimals and abbreviations whole", () => assert.deepEqual(sentences("We scanned 40 infants with r = 0.45 overall. Results from Smith et al. Were similar in every group. It works!"), ["We scanned 40 infants with r = 0.45 overall.", "Results from Smith et al. Were similar in every group.", "It works!"]));
test("a finding is an exact quote", () => { const p = { abstract: "Background is here for everyone to read. We found that theory of mind improves steadily with age in children. Thanks to all." }; const f = finding(p, terms("theory of mind in children")); assert.ok(p.abstract.includes(f)); assert.match(f, /^We found/); });
