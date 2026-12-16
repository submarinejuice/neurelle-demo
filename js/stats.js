// The demo's statistics, in plain JavaScript. Runs in a Web Worker and in Node
// (tests/), where every number is compared with scikit-learn and SciPy.
export const EDGES = 741, REGIONS = 39;

export function rng(seed) {                       // mulberry32: small, seedable
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function shuffle(a, rand) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1)), t = a[i];
    a[i] = a[j]; a[j] = t;
  }
  return a;
}
export const mean = a => { let s = 0; for (const x of a) s += x; return s / a.length; };
export function pearson(a, b) {
  const ma = mean(a), mb = mean(b);
  let ab = 0, aa = 0, bb = 0;
  for (let i = 0; i < a.length; i++) { const x = a[i] - ma, y = b[i] - mb; ab += x * y; aa += x * x; bb += y * y; }
  return ab / Math.sqrt(aa * bb);
}
export function ranks(a) {                        // ties share their average rank
  const o = Array.from(a, (_, i) => i).sort((i, j) => a[i] - a[j]), r = new Float64Array(a.length);
  for (let i = 0; i < o.length;) {
    let j = i;
    while (j + 1 < o.length && a[o[j + 1]] === a[o[i]]) j++;
    for (let k = i; k <= j; k++) r[o[k]] = (i + j) / 2 + 1;
    i = j + 1;
  }
  return r;
}
export const spearman = (a, b) => pearson(ranks(a), ranks(b));
export const permP = (observed, nulls) => { let n = 0; for (const x of nulls) if (x >= observed) n++; return (1 + n) / (1 + nulls.length); };
export function quantile(a, q) {
  const s = Float64Array.from(a).sort(), k = (s.length - 1) * q, i = Math.floor(k);
  return s[i] + (s[Math.min(i + 1, s.length - 1)] - s[i]) * (k - i);
}

// ── Children vs adults: Welch t for all 741 region pairs ────────────────────
export function groupModel(Z, people) {
  const n = people.length, isB = people.map(p => p.group === "adult" ? 1 : 0);
  const nB = isB.reduce((a, b) => a + b, 0), nA = n - nB;
  const S = new Float64Array(EDGES), Q = new Float64Array(EDGES);
  for (let i = 0; i < n; i++) for (let e = 0; e < EDGES; e++) { const z = Z[i * EDGES + e]; S[e] += z; Q[e] += z * z; }
  const sB = new Float64Array(EDGES), qB = new Float64Array(EDGES);
  function tstats(adults, out) {                  // adults: row numbers of the smaller group
    sB.fill(0); qB.fill(0);
    for (let k = 0; k < nB; k++) { const o = adults[k] * EDGES; for (let e = 0; e < EDGES; e++) { const z = Z[o + e]; sB[e] += z; qB[e] += z * z; } }
    let max = 0;
    for (let e = 0; e < EDGES; e++) {
      const mB = sB[e] / nB, mA = (S[e] - sB[e]) / nA;
      const vB = (qB[e] - nB * mB * mB) / (nB - 1), vA = (Q[e] - qB[e] - nA * mA * mA) / (nA - 1);
      const t = (mA - mB) / Math.sqrt(vA / nA + vB / nB), a = Math.abs(t);
      if (a > max) max = a;
      if (out) out[e] = t;
    }
    return max;
  }
  const t = new Float64Array(EDGES);
  const real = []; isB.forEach((b, i) => b && real.push(i));
  tstats(real, t);
  const idx = Array.from({ length: n }, (_, i) => i);
  return { observed: t, permute: rand => tstats(shuffle(idx, rand)) };
}

// ── Change with age among the children: Spearman r for all pairs ────────────
export function ageModel(Z, people) {
  const rows = people.map((p, i) => p.group === "child" ? i : -1).filter(i => i >= 0), n = rows.length;
  const unit = v => { const m = mean(v); let s = 0; const o = Float64Array.from(v, x => x - m); for (const x of o) s += x * x; s = Math.sqrt(s); return o.map(x => x / s); };
  const age = unit(ranks(rows.map(i => people[i].age)));
  const R = new Float64Array(n * EDGES), col = new Float64Array(n);
  for (let e = 0; e < EDGES; e++) {
    for (let i = 0; i < n; i++) col[i] = Z[rows[i] * EDGES + e];
    const u = unit(ranks(col));
    for (let i = 0; i < n; i++) R[i * EDGES + e] = u[i];
  }
  const acc = new Float64Array(EDGES);
  function rs(a, out) {
    acc.fill(0);
    for (let i = 0; i < n; i++) { const o = i * EDGES, w = a[i]; for (let e = 0; e < EDGES; e++) acc[e] += w * R[o + e]; }
    let max = 0;
    for (let e = 0; e < EDGES; e++) { const v = Math.abs(acc[e]); if (v > max) max = v; }
    if (out) out.set(acc);
    return max;
  }
  const r = new Float64Array(EDGES); rs(age, r);
  const a = Float64Array.from(age);
  return { observed: r, permute: rand => rs(shuffle(a, rand)) };
}

// ── Ridge regression, 5 folds, leave-one-out choice of penalty ──────────────
export function eigSym(A, n) {                    // cyclic Jacobi; A (row-major) is overwritten
  const V = new Float64Array(n * n); for (let i = 0; i < n; i++) V[i * n + i] = 1;
  for (let sweep = 0; sweep < 40; sweep++) {
    let off = 0, diag = 0;
    for (let i = 0; i < n; i++) { diag += A[i * n + i] ** 2; for (let j = i + 1; j < n; j++) off += A[i * n + j] ** 2; }
    if (off <= 1e-22 * diag) break;
    for (let p = 0; p < n - 1; p++) for (let q = p + 1; q < n; q++) {
      const g = A[p * n + q]; if (g === 0) continue;
      const th = (A[q * n + q] - A[p * n + p]) / (2 * g), t = (th >= 0 ? 1 : -1) / (Math.abs(th) + Math.sqrt(th * th + 1));
      const c = 1 / Math.sqrt(t * t + 1), s = t * c;
      for (let k = 0; k < n; k++) { const a = A[k * n + p], b = A[k * n + q]; A[k * n + p] = c * a - s * b; A[k * n + q] = s * a + c * b; }
      for (let k = 0; k < n; k++) { const a = A[p * n + k], b = A[q * n + k]; A[p * n + k] = c * a - s * b; A[q * n + k] = s * a + c * b; }
      for (let k = 0; k < n; k++) { const a = V[p * n + k], b = V[q * n + k]; V[p * n + k] = c * a - s * b; V[q * n + k] = s * a + c * b; }
    }
  }
  return { values: Float64Array.from({ length: n }, (_, i) => A[i * n + i]), vectors: V };   // row k = eigenvector k
}
const ALPHAS = Array.from({ length: 25 }, (_, i) => 10 ** (-1 + i * 0.25));

function foldModel(Z, rows, fold, f) {
  const tr = [], te = []; fold.forEach((g, i) => (g === f ? te : tr).push(i));
  const n = tr.length, X = new Float64Array(n * EDGES), T = new Float64Array(te.length * EDGES);
  for (let e = 0; e < EDGES; e++) {               // standardise on the training people only
    let m = 0, s = 0;
    for (const i of tr) m += Z[rows[i] * EDGES + e]; m /= n;
    for (const i of tr) s += (Z[rows[i] * EDGES + e] - m) ** 2; s = Math.sqrt(s / n) || 1;
    tr.forEach((i, k) => { X[k * EDGES + e] = (Z[rows[i] * EDGES + e] - m) / s; });
    te.forEach((i, k) => { T[k * EDGES + e] = (Z[rows[i] * EDGES + e] - m) / s; });
  }
  const dot = (A, i, B, j) => { let s = 0; const a = i * EDGES, b = j * EDGES; for (let e = 0; e < EDGES; e++) s += A[a + e] * B[b + e]; return s; };
  const K = new Float64Array(n * n), C = new Float64Array(te.length * n);
  for (let i = 0; i < n; i++) for (let j = i; j < n; j++) K[i * n + j] = K[j * n + i] = dot(X, i, X, j);
  for (let i = 0; i < te.length; i++) for (let j = 0; j < n; j++) C[i * n + j] = dot(T, i, X, j);
  const { values, vectors: Q } = eigSym(K, n);
  let icpt = 0, best = -1;                        // the constant direction is the unpenalised intercept
  for (let k = 0; k < n; k++) { let s = 0; for (let i = 0; i < n; i++) s += Q[k * n + i]; if (Math.abs(s) > best) { best = Math.abs(s); icpt = k; } }
  const W = ALPHAS.map(a => values.map((v, k) => k === icpt ? 0 : 1 / (Math.max(v, 0) + a)));
  const G = W.map(w => { const g = new Float64Array(n); for (let k = 0; k < n; k++) for (let i = 0; i < n; i++) g[i] += w[k] * Q[k * n + i] ** 2; return g; });
  const v = new Float64Array(n), c = new Float64Array(n), keep = new Float64Array(n);
  return {
    tr, te,
    fit(yTrain) {                                 // returns predictions for the held-out people
      const m = mean(yTrain);
      for (let k = 0; k < n; k++) { let s = 0; for (let i = 0; i < n; i++) s += Q[k * n + i] * (yTrain[i] - m); v[k] = s; }
      let low = Infinity;
      for (let a = 0; a < ALPHAS.length; a++) {
        c.fill(0);
        for (let k = 0; k < n; k++) { const w = W[a][k] * v[k]; if (w) for (let i = 0; i < n; i++) c[i] += w * Q[k * n + i]; }
        let err = 0; for (let i = 0; i < n; i++) err += (c[i] / G[a][i]) ** 2;
        if (err < low) { low = err; keep.set(c); }
      }
      return te.map((_, i) => { let s = m; for (let j = 0; j < n; j++) s += C[i * n + j] * keep[j]; return s; });
    },
  };
}
export function predictModel(Z, people, folds, target, controlAge = target !== "age") {
  const { rows, fold } = folds[target], y = rows.map(i => people[i][target]), A = rows.map(i => people[i].age);
  const models = [0, 1, 2, 3, 4].map(f => foldModel(Z, rows, fold, f));
  function run(t, control) {
    const pred = new Float64Array(t.length), truth = new Float64Array(t.length);
    for (const { tr, te, fit } of models) {
      let b = 0, a0 = 0;
      if (control) {                              // age is removed using the training people only: no leakage
        const at = tr.map(i => A[i]), yt = tr.map(i => t[i]), ma = mean(at), my = mean(yt);
        let sxy = 0, sxx = 0; at.forEach((x, i) => { sxy += (x - ma) * (yt[i] - my); sxx += (x - ma) ** 2; });
        b = sxy / sxx; a0 = my - b * ma;
      }
      const p = fit(tr.map(i => t[i] - (control ? a0 + b * A[i] : 0)));
      te.forEach((i, k) => { pred[i] = p[k]; truth[i] = t[i] - (control ? a0 + b * A[i] : 0); });
    }
    return { pred, truth, r: pearson(pred, truth) };
  }
  const obs = run(y, controlAge), perm = y.slice();
  let mae = 0; obs.pred.forEach((p, i) => { mae += Math.abs(p - obs.truth[i]) / y.length; });
  return { observed: obs.r, pred: Array.from(obs.pred), truth: Array.from(obs.truth), mae, n: y.length, controlAge,
           rawR: controlAge ? run(y, false).r : obs.r, permute: rand => run(shuffle(perm, rand), controlAge).r };
}
export function buildModel(kind, params, data) {
  if (kind === "groups") return groupModel(data.Z, data.people);
  if (kind === "age") return ageModel(data.Z, data.people);
  if (kind === "predict") return predictModel(data.Z, data.people, data.folds, params.target);
  throw new Error("unknown analysis: " + kind);
}
export function edgeList() { const o = []; for (let i = 0; i < REGIONS; i++) for (let j = i + 1; j < REGIONS; j++) o.push([i, j]); return o; }

// The baseline a brain model has to beat: the same folds, age as the only input.
export function ageBaseline(people, folds, target) {
  const { rows, fold } = folds[target], y = rows.map(i => people[i][target]), A = rows.map(i => people[i].age), pred = new Float64Array(y.length);
  for (let f = 0; f < 5; f++) {
    const tr = fold.map((g, i) => g === f ? -1 : i).filter(i => i >= 0), ma = mean(tr.map(i => A[i])), my = mean(tr.map(i => y[i]));
    let sxy = 0, sxx = 0; for (const i of tr) { sxy += (A[i] - ma) * (y[i] - my); sxx += (A[i] - ma) ** 2; }
    fold.forEach((g, i) => { if (g === f) pred[i] = my + sxy / sxx * (A[i] - ma); });
  }
  return pearson(pred, y);
}
