// One array task: builds the analysis, runs its share of permutations, reports back.
import { buildModel, rng, ageBaseline } from "./stats.js";
onmessage = ({ data: m }) => {
  if (m.kind === "shop") {                        // Model shop: one leaderboard row per score, no shuffling
    for (const target of m.targets) { const { observed, rawR, n, mae } = buildModel("predict", { target }, m.data); postMessage({ target, n, mae, beyond: observed, brain: rawR, age: ageBaseline(m.data.people, m.data.folds, target) }); }
    return postMessage({ done: true });
  }
  const t0 = performance.now(), model = buildModel(m.kind, m.params, m.data), rand = rng(m.seed);
  postMessage({ type: "log", line: `model ready in ${Math.round(performance.now() - t0)} ms, seed ${m.seed}` });
  const nulls = new Float64Array(m.perms), step = Math.max(1, Math.floor(m.perms / 25));
  for (let i = 0; i < m.perms; i++) {
    nulls[i] = model.permute(rand);
    if ((i + 1) % step === 0) postMessage({ type: "progress", done: i + 1 });
  }
  const { permute, ...rest } = model;
  postMessage({ type: "done", nulls, model: rest, ms: performance.now() - t0 });
};
