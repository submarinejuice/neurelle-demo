import test from "node:test"; import assert from "node:assert/strict"; import fs from "node:fs";
import * as S from "../js/stats.js";
const here = new URL("..", import.meta.url), read = p => fs.readFileSync(new URL(p, here));
const b = read("data/fisher_z.f32"), Z = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
const D = JSON.parse(read("data/ds000228.json")), ref = JSON.parse(read("tests/reference.json")), E = S.edgeList();
const near = (a, b, tol, m) => assert.ok(Math.abs(a - b) <= tol, `${m}: ${a} vs ${b}`);
const at = name => E.findIndex(([i, j]) => `${D.labels[i]} ↔ ${D.labels[j]}` === name);

test("participants match the published counts", () => {
  assert.equal(D.people.length, 155);
  assert.equal(D.people.filter(p => p.group === "child").length, 122);
});
test("Welch t matches SciPy", () => {
  const m = S.groupModel(Z, D.people);
  for (const e of ref.groups.most_different) near(m.observed[at(e.regions)], e.t, .006, e.regions);
});
test("Spearman r matches SciPy", () => {
  const m = S.ageModel(Z, D.people);
  for (const e of ref.age.strongest) near(m.observed[at(e.regions)], e.spearman_r, .0006, e.regions);
});
for (const t of ["age", "tom", "false_belief", "wppsi", "kbit", "dccs"]) test("ridge prediction matches scikit-learn: " + t, () => {
  const m = S.predictModel(Z, D.people, D.folds, t), r = ref["predict_" + t];
  assert.equal(m.n, r.n); near(m.observed, r.pearson_r_predicted_vs_actual, .0011, "r"); near(m.mae, r.mean_absolute_error, .0011, "mae");
  if (r.r_without_age_control != null) near(m.rawR, r.r_without_age_control, .0011, "raw r");
});
test("permutations repeat for a seed and differ between seeds", () => {
  const run = s => { const m = S.groupModel(Z, D.people), r = S.rng(s); return [m.permute(r), m.permute(r)]; };
  assert.deepEqual(run(7), run(7)); assert.notDeepEqual(run(7), run(8));
});
test("a permutation p-value is never zero", () => assert.equal(S.permP(9, [1, 2, 3]), .25));
