// The notebook's kernel: runs the visitor's own JavaScript in a worker. Names
// assigned without const or let stay available to the next cell.
import * as stats from "./stats.js";
let out = [], scope = {};
const env = {
  stats, print: (...a) => out.push({ text: a.map(x => typeof x === "string" ? x : JSON.stringify(x, (_, v) => ArrayBuffer.isView(v) ? Array.from(v) : v)).join(" ") }),
  scatter: (x, y, xlab = "x", ylab = "y") => out.push({ plot: "scatter", x: Array.from(x, Number), y: Array.from(y, Number), xlab: String(xlab), ylab: String(ylab) }),
  hist: (values, xlab = "value") => out.push({ plot: "hist", values: Array.from(values, Number), xlab: String(xlab) }),
};
const box = new Proxy(scope, { has: (t, k) => typeof k === "string" && (k in t || k in env || !(k in globalThis)), get: (t, k) => k === Symbol.unscopables ? undefined : k in t ? t[k] : k in env ? env[k] : (() => { throw new ReferenceError(k + " is not defined"); })(), set: (t, k, v) => { t[k] = v; return true; } });
onmessage = async ({ data: m }) => {
  if (m.data) { const { Z, D } = m.data; Object.assign(env, { people: D.people, labels: D.labels, networks: D.networks, pairs: stats.edgeList(), connectivity: i => Z.slice(i * stats.EDGES, (i + 1) * stats.EDGES) }); return; }
  out = []; const t = performance.now(); let error = "";
  try { const r = await Function("box", `with (box) { return (async () => { ${m.code}\n })(); }`)(box); if (r !== undefined) env.print(r); } catch (e) { error = `${e.name}: ${e.message}`; }
  postMessage({ id: m.id, out: out.slice(0, 200), error, ms: performance.now() - t });
};
