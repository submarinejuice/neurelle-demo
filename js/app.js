import { Cluster, ACTIVE, parseTime, fmtTime } from "./sched.js";
import { EDGES, edgeList, pearson, spearman, permP, quantile, mean } from "./stats.js";
import { esc, num, int, scatter, histogram, growthLine, heatmap } from "./charts.js";
import { makePanels, saveNote, voice } from "./panels.js";
import { log, remember, facts } from "./store.js";

const $ = id => document.getElementById(id), now = () => performance.now() / 1000;
const PAIRS = edgeList(), cluster = new Cluster({ limitCpuSec: 3600 }), workers = new Map();
const SCORES = { age: "age", tom: "theory of mind", false_belief: "false-belief understanding", wppsi: "block design (WPPSI)", kbit: "verbal IQ (KBIT, raw)", dccs: "card sorting (DCCS)" };
const TITLES = { groups: "Children vs adults", age: "Change with age in children", predict: "Prediction" };
const plural = (n, w) => `${int(n)} ${w}${n === 1 ? "" : "s"}`, cap = s => s[0].toUpperCase() + s.slice(1);
const ptxt = (p, n) => p <= 1 / (n + 1) + 1e-12 ? `p < ${p < .001 ? "0.001" : num(p, 3)}` : p < .001 ? "p < 0.001" : `p = ${num(p, 3)}`;
let D, Z, atlas, scan, selected = null, panels = null;

// Update a node in place, so a click or focus survives the next refresh.
function morph(a, b) {
  if (a.isEqualNode(b)) return;
  if (a.nodeType !== b.nodeType || a.nodeName !== b.nodeName) { a.replaceWith(b.cloneNode(true)); return; }
  if (a.nodeType === 3) { a.data = b.data; return; }
  for (const { name } of [...a.attributes]) if (!b.hasAttribute(name) && name !== "open") a.removeAttribute(name);
  for (const { name, value } of b.attributes) if (a.getAttribute(name) !== value) a.setAttribute(name, value);
  const x = [...a.childNodes], y = [...b.childNodes];
  y.forEach((n, i) => x[i] ? morph(x[i], n) : a.append(n.cloneNode(true)));
  x.slice(y.length).forEach(n => n.remove());
}
function patch(el, html) {
  if (el._html === html) return; el._html = html;
  const t = document.createElement("template"); t.innerHTML = html;
  const x = [...el.childNodes], y = [...t.content.childNodes];
  y.forEach((n, i) => x[i] ? morph(x[i], n) : el.append(n.cloneNode(true)));
  x.slice(y.length).forEach(n => n.remove());
}

// ── Running jobs ────────────────────────────────────────────────────────────
function startTask(t) {
  const job = t.job, w = new Worker(new URL("./worker.js", import.meta.url), { type: "module" });
  const line = s => t.log.push(s);
  workers.set(t, w); line(`started on ${t.node}: 1 CPU, ${job.mem} GB`);
  const end = (state, why) => { w.terminate(); workers.delete(t); if (cluster.finish(t, state, now())) line(why); step(); };
  w.onmessage = ({ data: m }) => {
    if (m.type === "log") line(m.line);
    if (m.type === "progress") t.progress = m.done / job.perms;
    if (m.type === "done") { t.progress = 1; t.nulls = m.nulls; job.model ??= m.model; end("COMPLETED", `finished ${int(job.perms)} shuffles in ${num(m.ms / 1000)} s`); }
  };
  w.onerror = e => { e.preventDefault(); end("FAILED", "error: " + (e.message || "the worker could not start")); };
  w.postMessage({ kind: job.kind, params: { target: job.target }, perms: job.perms, seed: job.id * 1000 + t.index, data: { Z, people: D.people, folds: D.folds } });
}
function kill(t, why) { workers.get(t)?.terminate(); workers.delete(t); t.log.push(why); }
function submit(spec) {
  const job = cluster.submit(spec, now());
  job.finished = new Promise(r => { job.resolve = r; });
  log("cluster.submit", `job ${job.id}, ${job.name}, ${plural(job.array, "task")}`); step(); return job;
}
function step() {
  const { started, timedOut } = cluster.tick(now());
  timedOut.forEach(t => kill(t, "cancelled: the task reached its time limit"));
  started.forEach(startTask);
  for (const j of cluster.jobs) if (!j.closed && !j.tasks.some(t => ACTIVE.has(t.state))) { j.closed = true; j.result = collect(j); j.summary = summary(j); const s = Cluster.state(j); log("cluster.job", `job ${j.id} ${s.toLowerCase()}`, (now() - j.submitted) * 1000, s === "COMPLETED" || s === "CANCELLED"); if (j.result) remember(j.summary, `A tool returned it, job ${j.id}`); j.resolve(j); }
  draw();
}
setInterval(() => { if (cluster.tasks().some(t => ACTIVE.has(t.state))) step(); }, 200);

function collect(job) {
  const ok = job.tasks.filter(t => t.nulls); if (!ok.length) return null;
  const nulls = new Float64Array(ok.reduce((s, t) => s + t.nulls.length, 0)); let o = 0;
  for (const t of ok) { nulls.set(t.nulls, o); o += t.nulls.length; t.nulls = null; }
  const m = job.model, r = { nulls, n: nulls.length, partial: ok.length < job.tasks.length };
  if (job.kind === "predict") return { ...m, ...r, p: permP(m.observed, nulls) };
  const sorted = nulls.slice().sort(), above = v => { let a = 0, b = sorted.length; while (a < b) { const c = (a + b) >> 1; sorted[c] >= v ? b = c : a = c + 1; } return sorted.length - a; };
  const edges = PAIRS.map(([i, j], e) => ({ i, j, e, v: m.observed[e], p: (1 + above(Math.abs(m.observed[e]))) / (1 + r.n) })).sort((a, b) => Math.abs(b.v) - Math.abs(a.v));
  return { ...r, edges, cut: quantile(nulls, .95), sig: edges.filter(x => x.p < .05).length };
}
const pairName = x => `${D.labels[x.i]} ↔ ${D.labels[x.j]}`;
function groupDiff() {
  const M = D.labels.map(() => new Array(D.labels.length).fill(0)), A = [], C = [];
  D.people.forEach((p, i) => (p.group === "adult" ? A : C).push(i));
  PAIRS.forEach(([i, j], e) => { const f = rows => mean(rows.map(r => Z[r * EDGES + e])); M[i][j] = M[j][i] = f(A) - f(C); });
  return M;
}
let diffCache;
function summary(j) {                             // one line, for memory, notes and combined reports
  const r = j.result; if (!r) return "No result: no task finished.";
  if (j.kind === "predict") return `Connectivity ${r.p < .05 && r.observed > 0 ? "predicts" : "does not reliably predict"} ${SCORES[j.target]}${r.controlAge ? " beyond age" : ""} (r = ${num(r.observed)}, ${ptxt(r.p, r.n)})`;
  return `${r.sig} of ${EDGES} connections ${j.kind === "groups" ? "differ between children and adults" : "change with age in children"} (strongest: ${pairName(r.edges[0])})`;
}
const report = j => `# Job ${j.id}: ${j.name}\n\n**${j.summary}.**\n\n- Data: [[Demo dataset]], OpenNeuro ds000228 (CC0)\n- Shuffles: ${int(j.result.n)}\n- Array tasks: ${j.tasks.length}\n- Method: [[Connectivity basics]]\n\n## Caveats\n\n- ${j.kind === "age" ? "Different children at different ages, not the same children over time." : j.kind === "groups" ? "Children and adults can also differ in head motion." : "A small sample gives an uncertain estimate."}\n- Demonstration only.`;

const resultHTML = (job, width) => resultBody(job, width) + (job.result ? `<div class="acts"><button class="small" data-save="${job.id}">Save to notes</button></div>` : "");
function resultBody(job, width) {
  const r = job.result, w = Math.max(260, Math.min(480, width > 730 ? (width - 18) / 2 : width));
  if (!r) return `<p>No task finished, so there is no result. ${job.tasks.some(t => t.state === "TIMEOUT") ? "Raise the time limit or lower the shuffles per task." : ""}</p>`;
  const part = r.partial ? `<p class="muted">Some tasks did not finish. This uses the ${int(r.n)} shuffles that did.</p>` : "";
  const fig = (t, s, after = "") => `<figure><figcaption>${t}</figcaption>${s}${after}</figure>`;
  if (job.kind === "predict") {
    const good = r.p < .05 && r.observed > 0, name = SCORES[job.target];
    const pts = r.truth.map((x, i) => ({ x, y: r.pred[i], tip: `Actual ${num(x)}\nPredicted ${num(r.pred[i])}` }));
    return part + `<p>${good ? `<b>Yes, better than chance.</b>` : `<b>No. This result could easily be chance.</b>`} The predictions for held-out people correlate with their real ${esc(name)} at r = ${num(r.observed)} (${ptxt(r.p, r.n)}, ${int(r.n)} shuffles, ${r.pred.length} people).</p>` +
      (r.controlAge ? `<p>Without removing age first, r would be ${num(r.rawR)}. ${r.rawR > r.observed + .1 ? "Much of that apparent skill is just the model noticing who is older." : "Removing age does not rescue the prediction here."}</p>` : `<p>This includes both children and adults, so part of the score comes from telling the two groups apart.</p>`) +
      `<div class="figs">${fig("Shuffled scores vs the real result", histogram({ w, values: r.nulls, marks: [{ name: "Real r", v: r.observed }], xlab: "r between predicted and actual", label: "Histogram of r after shuffling, with the real r marked" }))}${fig("Predicted vs actual", scatter({ w, pts, diagonal: true, xlab: `Actual ${name}${r.controlAge ? ", age removed" : ""}`, ylab: "Predicted", label: "Scatter of predicted against actual scores" }), `<div class="legend">Dashed line: a perfect prediction</div>`)}</div>`;
  }
  const g = job.kind === "groups", top = r.edges[0], kids = D.people.map((p, i) => [p, i]).filter(([p]) => p.group === "child");
  const more = r.edges.filter(x => x.p < .05 && (g ? x.v < 0 : x.v > 0)).length;
  const second = g ? fig("Adults minus children, by network", heatmap({ w, M: diffCache ??= groupDiff(), labels: D.labels, networks: D.networks, lim: .4, names: ["Stronger in children", "Stronger in adults"] }), `<div class="legend"><span>Children stronger</span><span class="ramp"></span><span>Adults stronger</span></div>`)
    : fig(`Strongest pair: ${esc(pairName(top))}`, scatter({ w, pts: kids.map(([p, i]) => ({ x: p.years, y: Z[i * EDGES + top.e], tip: `Age ${num(p.years, 1)}\nConnectivity ${num(Z[i * EDGES + top.e])}` })), xlab: "Age in years", ylab: "Connectivity (Fisher z)", label: "Connectivity of the strongest pair against age" }));
  return part + `<p><b>${int(r.sig)} of ${EDGES} connections ${g ? "differ between children and adults" : "change with age"}</b> after correcting for testing all of them (${int(r.n)} shuffles). ${r.sig ? (g ? `${more} of those are stronger in adults and ${r.sig - more} in children.` : `${more} get stronger as children get older and ${r.sig - more} get weaker.`) : ""}</p>` +
    (g ? `<p>Children and adults can also differ in how much they move in the scanner, so treat this as a difference between groups, not proof of brain development.</p>` : `<p>These are different children at different ages, not the same children followed over time.</p>`) +
    `<div class="figs">${fig("Strongest result in each shuffle", histogram({ w, values: r.nulls, marks: [{ name: "95% of shuffles below", v: r.cut }, { name: "Strongest real pair", v: Math.abs(top.v) }], xlab: g ? "Largest |t| across 741 pairs" : "Largest |r| across 741 pairs", label: "Histogram of the strongest result in each shuffle, with the real one marked" }))}${second}</div>` +
    `<details><summary>The eight strongest connections</summary><div class="scroll"><table><thead><tr><th>Regions</th><th class="num">${g ? "Welch t" : "Spearman r"}</th><th class="num">Corrected p</th><th>${g ? "Stronger in" : "With age"}</th></tr></thead><tbody>${r.edges.slice(0, 8).map(x => `<tr><td>${esc(pairName(x))}</td><td class="num">${num(x.v)}</td><td class="num">${x.p < .001 ? "< 0.001" : num(x.p, 3)}</td><td>${g ? (x.v > 0 ? "children" : "adults") : (x.v > 0 ? "stronger" : "weaker")}</td></tr>`).join("")}</tbody></table></div></details>`;
}

// ── Cluster page ────────────────────────────────────────────────────────────
const scriptFor = s => `#!/bin/bash
#SBATCH --account=demo-mini
#SBATCH --job-name=${s.name}
#SBATCH --array=0-${s.array - 1}
#SBATCH --cpus-per-task=1
#SBATCH --mem=${s.mem}G
#SBATCH --time=${fmtTime(s.time)}

run_analysis ${s.kind}${s.kind === "predict" ? " --target " + s.target : ""} \\
  --shuffles ${s.perms} \\
  --seed $SLURM_ARRAY_TASK_ID`;
const jobName = (kind, target) => kind === "predict" ? "predict-" + target.replace("_", "-") : kind === "groups" ? "child-adult" : "age-change";
const readForm = () => { const kind = $("kind").value, target = $("target").value; return { kind, target, name: jobName(kind, target), array: +$("array").value, perms: +$("perms").value, mem: +$("mem").value, time: parseTime($("time").value) }; };
function formError(s) {
  if (!Number.isInteger(s.perms) || s.perms < 10) return "use at least 10 shuffles per task";
  if (s.kind === "predict" && s.perms > 2000) return "prediction refits the model on every shuffle: use at most 2,000 per task";
  if (s.perms > 50000) return "use at most 50,000 shuffles per task";
  return "";
}
function syncForm() { const s = readForm(); $("targetrow").hidden = s.kind !== "predict"; $("script").textContent = scriptFor({ ...s, time: s.time || 0 }); }
const stateTag = s => `<span class="state ${s}">${cap(s.toLowerCase())}</span>`;
const progress = j => j.tasks.reduce((s, t) => s + t.progress, 0) / j.tasks.length;
const counts = j => { const c = {}; j.tasks.forEach(t => { c[t.state] = (c[t.state] || 0) + 1; }); return c; };

function drawCluster(t) {
  patch($("nodes"), cluster.nodes.map(n => {
    const l = cluster.load(n);
    return `<div class="node"><h2>${n.name}<span>${l.cpus} of ${n.cpus} CPUs busy</span></h2><div class="cpus">${Array.from({ length: n.cpus }, (_, i) => { const x = l.tasks[i]; return x ? `<div class="cpu on"><span>${x.job.id}_${x.index}</span><b style="width:${Math.round(x.progress * 100)}%"></b></div>` : `<div class="cpu"><span>idle</span></div>`; }).join("")}</div><div class="cap"><span>Memory</span><span>${l.mem} of ${n.mem} GB</span></div><div class="meter"><i style="width:${l.mem / n.mem * 100}%"></i></div></div>`;
  }).join(""));
  const u = cluster.used(t), v = cluster.reserved(t);
  patch($("alloc"), `<div class="cap"><span><b>Allocation demo-mini</b></span><span>${num(u / 60, 1)} of ${cluster.limit / 60} CPU-minutes used${v > 1 ? `, up to ${num(v / 60, 1)} more held for active jobs` : ""}</span></div><div class="meter"><i style="width:${Math.min(100, u / cluster.limit * 100)}%"></i></div><p class="fine">Reload the page to start with a fresh allocation.</p>`);
  patch($("queue"), cluster.jobs.length ? `<div class="scroll"><table class="stack"><thead><tr><th>Job</th><th>Analysis</th><th>State</th><th>Tasks</th><th>Time</th><th></th></tr></thead><tbody>${cluster.jobs.slice().reverse().map(j => {
    const s = Cluster.state(j), c = counts(j), on = ACTIVE.has(s), st = j.tasks.filter(x => x.start != null), el = st.length ? Math.max(...st.map(x => x.end ?? t)) - Math.min(...st.map(x => x.start)) : 0;
    return `<tr><td data-l="Job">${j.id}</td><td data-l="Analysis">${esc(j.name)}</td><td data-l="State">${stateTag(s)}</td><td data-l="Tasks">${on ? `${c.RUNNING || 0} running, ${c.PENDING || 0} waiting${c.PENDING ? " (Resources)" : ""}` : `${c.COMPLETED || 0} of ${j.tasks.length} finished`}<div class="meter"><i style="width:${Math.round(progress(j) * 100)}%"></i></div></td><td data-l="Time">${num(el, 1)} s</td><td><span class="acts"><button class="small" data-view="${j.id}">${j.result ? "Results" : "Logs"}</button>${on ? `<button class="small" data-cancel="${j.id}">Cancel</button>` : ""}</span></td></tr>`;
  }).join("")}</tbody></table></div>` : `<p class="muted">No jobs yet. Submit one above, or ask a question in <a href="#chat">Chat</a> that needs the cluster.</p>`);
  const j = cluster.jobs.find(x => x.id === selected);
  patch($("jobview"), j ? `<div class="panel" id="job${j.id}"><h2>Job ${j.id}: ${esc(j.kind === "predict" ? "Predict " + SCORES[j.target] : TITLES[j.kind])}</h2>${j.closed ? resultHTML(j, $("jobview").clientWidth - 38) : `<p class="muted">Running. Results appear here when every task has finished.</p>`}<details${j.result ? "" : " open"}><summary>Task logs</summary><pre class="logbox">${esc(j.tasks.map(x => x.log.map(l => `[${j.id}_${x.index}] ${l}`).join("\n") || `[${j.id}_${x.index}] ${x.state === "PENDING" ? "waiting for resources" : "never started"}`).join("\n"))}</pre></details></div>` : "");
}

// ── Chat ────────────────────────────────────────────────────────────────────
const msgs = [];
const table = (head, rows) => `<div class="scroll"><table><thead><tr>${head.map((h, i) => `<th${i ? ' class="num"' : ""}>${h}</th>`).join("")}</tr></thead><tbody>${rows.map(r => `<tr>${r.map((c, i) => `<td${i ? ' class="num"' : ""}>${esc(c)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
const kidsWith = k => D.people.filter(p => p.group === "child" && p[k] != null);
const fitLine = (x, y) => { const mx = mean(x), my = mean(y); let a = 0, b = 0; x.forEach((v, i) => { a += (v - mx) * (y[i] - my); b += (v - mx) ** 2; }); return v => my + a / b * (v - mx); };
const scoreChart = (k, w) => { const p = kidsWith(k), x = p.map(q => q.years), y = p.map(q => q[k]); return scatter({ w, pts: p.map(q => ({ x: q.years, y: q[k], tip: `Age ${num(q.years, 1)}\nScore ${num(q[k])}` })), line: fitLine(x, y), xlab: "Age in years", ylab: cap(SCORES[k]), label: `${SCORES[k]} against age in ${p.length} children` }); };
const growthChart = (s, w) => growthLine({ w, xs: atlas.weeks, ys: s.mm3.map(v => v / 1000), xlab: "Postmenstrual age (weeks)", ylab: "Volume, left + right (cm³)", label: `${s.name} volume from 36 to 44 weeks`, tip: (x, y) => `Week ${x}\n${num(y)} cm³` });

const QUESTIONS = [
  { q: "How many children and adults are in the dataset?", s: "Who is in the data?", m: /how many|participants|people|count/i, go: () => {
    const g = k => D.people.filter(p => p.group === k), range = a => { const y = a.map(p => p.years); return `${num(Math.min(...y), 1)} to ${num(Math.max(...y), 1)}`; };
    return { steps: ["Searched the participant table <code>ds000228</code>"], body: () => `<p>There are <b>${D.people.length} people</b>: ${g("child").length} children and ${g("adult").length} adults. Everyone watched the same short film in the scanner.</p>` + `<div class="card">${table(["Group", "People", "Age range (years)", "Mean age"], ["child", "adult"].map(k => [k === "child" ? "Children" : "Adults", g(k).length, range(g(k)), num(mean(g(k).map(p => p.years)), 1)]))}</div>` };
  } },
  { q: "Can brain connectivity predict theory of mind, beyond age?", s: "Predict a score", m: /predict|beyond|machine|model/i, job: { kind: "predict", target: "tom", array: 16, perms: 250, mem: 2, time: 60 },
    plan: "This needs the cluster. I'll train a model on 741 brain connections to guess each child's theory-of-mind score, with age removed first. Then I'll repeat it with the scores shuffled to see what chance looks like." },
  { q: "Which connections differ between children and adults?", s: "Children vs adults", m: /differ|compare|versus|\bvs\b|connect/i, job: { kind: "groups", array: 16, perms: 20000, mem: 2, time: 60 },
    plan: "This needs the cluster. I'll compare all 741 connections, then shuffle who counts as a child or an adult thousands of times to find out how big a difference chance alone can produce." },
  { q: "Run three analyses in parallel and combine them", s: "Three workers at once", m: /parallel|three|agents|team|combine/i, team: [["groups", "", "Which connections differ between children and adults?"], ["age", "", "Which connections change with age in children?"], ["predict", "false_belief", "Can connectivity predict false-belief understanding, beyond age?"]],
    plan: "I'll give three workers one question each. They share the mini cluster, work at the same time and report back, and I'll combine their answers." },
  { q: "Does theory of mind improve with age?", s: "Theory of mind by age", m: /theory of mind|tom\b|older|improve|\bage\b/i, go: () => {
    const p = kidsWith("tom"), r = spearman(p.map(q => q.years), p.map(q => q.tom));
    return { steps: ["Joined ages and scores for the children", "Computed a rank correlation"], body: w => `<p><b>Yes.</b> Across ${p.length} children aged 3 to 12, older children score higher (Spearman r = ${num(r)}). That is why later analyses remove age first.</p><figure><figcaption>Theory-of-mind score by age</figcaption>${scoreChart("tom", Math.min(w, 620))}</figure><p class="fine">These are different children at each age, not the same children over time.</p>` };
  } },
  { q: "How much does a newborn's hippocampus grow from 36 to 44 weeks?", s: "Newborn hippocampus", m: /hippocamp|newborn|grow|week|atlas/i, go: () => {
    const s = atlas.structures.find(x => x.name === "Hippocampus"), a = s.mm3[0], b = s.mm3.at(-1);
    stage("atlas"); panels.three.group("Hippocampus & amygdala");
    return { steps: ["Looked up the hippocampus in the dHCP volumetric atlas"], body: w => `<p><b>About ${Math.round((b / a - 1) * 100)}%</b>, from ${num(a / 1000)} to ${num(b / 1000)} cm³ with both sides added together.</p><figure><figcaption>Hippocampus volume in the average newborn brain</figcaption>${growthChart(s, Math.min(w, 620))}</figure><p class="fine">These come from an average brain for each week, not from following individual babies.</p>` };
  } },
];
function ask(text) {
  text = text.trim(); if (!text) return;
  if (text[0] === "/" && command(text)) return;
  const said = text.match(/^(?:please )?remember (?:that )?(.+)/i), recall = /what do you remember|what do you know about me/i.test(text), plan = /^(?:add|schedule)\b/i.test(text) && panels.P.planner.addEvent(text);
  const hit = said || recall || plan ? null : QUESTIONS.find(q => q.q === text) || QUESTIONS.find(q => q.m.test(text)), m = { text, id: msgs.length };
  if (said) { remember(said[1], "You said it"); log("memory.save", said[1]); Object.assign(m, { steps: ["Saved a fact"], body: () => `<p>I'll remember that. You can see or correct it in <a href="#memory">Memory</a>.</p>` }); }
  else if (recall) { const f = facts().filter(x => !x.retired).map(x => `<li>${esc(x.text)} <span class="muted">(${esc(x.how.toLowerCase())})</span></li>`).join(""); m.steps = ["Searched memory"]; m.body = () => f ? `<ul>${f}</ul>` : `<p>Nothing yet. Tell me something with “remember that…”.</p>`; }
  else if (plan) { m.steps = ["Added a calendar event"]; m.body = () => `<p>Added <b>${esc(plan.title)}</b> for ${esc(panels.P.planner.fmt({ at: plan.date.getTime(), timed: plan.timed }))}. It's in your <a href="#planner">calendar</a>.</p>`; }
  else if (!hit) m.body = () => `<p>This demo only knows a few questions, because no language model is running. Try a suggestion below, type <code>/</code> for commands, or see <a href="#abilities">everything it can do</a>. The full app handles open questions.</p>`;
  else if (hit.job) Object.assign(m, { spec: { ...hit.job, name: jobName(hit.job.kind, hit.job.target || "") }, plan: hit.plan, steps: ["Found connectivity for 155 people, 39 regions each", "Wrote a job script"], phase: "ask" });
  else if (hit.team) Object.assign(m, { team: hit.team.map(([kind, target, brief]) => ({ brief, spec: { kind, target, name: jobName(kind, target), array: 4, perms: kind === "predict" ? 250 : 20000, mem: 2, time: 60 } })), plan: hit.plan, steps: ["Wrote a brief for each worker"], phase: "team" });
  else { const t = performance.now(); Object.assign(m, hit.go()); log("catalog.query", text, performance.now() - t); }
  msgs.push(m); draw();
  const mine = $("log").lastElementChild?.previousElementSibling; if (!mine) return;
  if (wide.matches) $("log").scrollTop += mine.getBoundingClientRect().top - $("log").getBoundingClientRect().top - 12;
  else mine.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion:reduce)").matches ? "auto" : "smooth" });
}
function botHTML(m, w) {
  let steps = (m.steps || []).map(s => `<li>${s}</li>`), h = m.plan ? `<p>${m.plan}</p>` : "";
  if (m.phase === "ask") h += `<div class="card"><pre>${esc(scriptFor(m.spec))}</pre><div class="acts"><button class="go" data-run="${m.id}">Approve and run</button><button data-decline="${m.id}">Don't run</button></div>${m.error ? `<p class="err">${esc(m.error)}</p>` : ""}</div>`;
  if (m.phase === "team") h += `<div class="card"><ul class="list">${m.team.map((t, i) => `<li><span><b>Worker ${i + 1}</b><br>${esc(t.brief)}</span></li>`).join("")}</ul><div class="acts"><button class="go" data-team="${m.id}">Approve and run all three</button><button data-decline="${m.id}">Don't run</button></div>${m.error ? `<p class="err">${esc(m.error)}</p>` : ""}</div>`;
  if (m.phase === "teamrun") {
    const left = m.team.filter(t => t.job && !t.job.closed).length;
    steps.push(`<li${left ? ' class="now"' : ""}>${left ? `${left} of 3 workers still running` : "All three workers reported back"}</li>`);
    h += `<div class="card"><ul class="list">${m.team.map((t, i) => `<li><span><b>Worker ${i + 1}</b>: ${esc(t.brief)}<br>${t.job.closed ? `${esc(t.job.summary)}${t.job.result ? "." : ""}` : `<span class="muted">${stateTag(Cluster.state(t.job))}, ${Math.round(progress(t.job) * 100)}%</span>`}</span><button class="small" data-goto="${t.job.id}">${t.job.closed ? "Full result" : "Watch"}</button></li>`).join("")}</ul></div>` + (left || m.team.some(t => !t.job.result) ? "" : `<p><b>Together:</b> connectivity clearly separates children from adults, and some connections shift with age within childhood. Whether it says anything about an individual child's abilities beyond their age is a much harder question, and Worker 3 tried just one of six possible scores, so its answer needs confirming in new data.</p>`);
  }
  if (m.phase === "declined") h += `<p class="muted">Not run. Nothing was submitted.</p>`;
  if (m.job) {
    const j = m.job, s = Cluster.state(j), c = counts(j), done = !ACTIVE.has(s);
    steps.push(`<li${done ? "" : ' class="now"'}>Submitted job <code>${j.id}</code> as ${plural(j.tasks.length, "array task")}</li>`);
    if (!done) h += `<div class="card"><b>${stateTag(s)}</b> <span class="muted">${c.RUNNING || 0} running, ${c.PENDING || 0} waiting, ${c.COMPLETED || 0} finished</span><div class="meter"><i style="width:${Math.round(progress(j) * 100)}%"></i></div><div class="acts"><a href="#cluster">Watch it on the cluster</a><button class="small" data-cancel="${j.id}">Cancel</button></div></div>`;
    else h += `<div>${resultHTML(j, w)}</div>`;
  }
  if (m.body) h += m.body(w);
  const done = m.body || m.job?.closed || m.phase === "teamrun" && m.team.every(t => t.job.closed), busy = steps.some(s => s.includes('class="now"')), waits = m.phase === "ask" || m.phase === "team";
  return (steps.length ? `<div class="run${busy ? " busy" : waits ? " waits" : ""}"><div class="runh"><i></i><b>${busy ? "working" : waits ? "waiting for you" : "done"}</b><span>${plural(steps.length, "step")}</span></div><ul class="steps">${steps.join("")}</ul></div>` : "") +
    `<div class="msg"><span class="av" aria-hidden="true">N</span><div class="bub">${h}</div></div>` + (done ? `<div class="acts under"><button class="small" data-say="${m.id}">🔊 Read</button></div>` : "");
}
const log_el = i => $("log").children[i * 2 + 1];
const LANDING = () => `<div class="landing"><p class="eyebrow">Public demo</p><h1>Neurelle, on open neuroimaging data</h1><p>Brain scans of 122 children aged 3 to 12 and 33 adults watching a short animated film, with theory-of-mind and cognitive scores. The questions are scripted, but every number is computed in your browser.</p><div class="tiles">${QUESTIONS.map((q, i) => `<button data-ask="${i}">${esc(q.q)}</button>`).join("")}</div><p class="cite">Richardson H, Lisandrelli G, Riobueno-Naylor A, Saxe R (2018). Development of the social brain from age three to twelve years. Nature Communications 9:1027. OpenNeuro ds000228, CC0.</p></div>`;
function drawChat() {
  const log = $("log"), box = log.clientWidth, w = Math.floor(box > 700 ? Math.min(860, (box - 74) * .86 - 32) : box - (box > 560 ? 100 : 64));
  $("chips").hidden = !msgs.length; $("convname").textContent = msgs[0]?.text || "New conversation";
  if (!msgs.length) { if (!log.querySelector(".landing")) log.innerHTML = LANDING(); return; }
  if (log.childElementCount !== msgs.length * 2) {
    if (log.querySelector(":scope>p,:scope>.landing")) log.textContent = "";
    for (let i = log.childElementCount / 2; i < msgs.length; i++) { const a = document.createElement("div"), b = document.createElement("div"); a.className = "you"; a.append(Object.assign(document.createElement("span"), { textContent: msgs[i].text })); b.className = "bot"; log.append(a, b); }
  }
  msgs.forEach((m, i) => { const frozen = (!m.job || m.job.closed) && (m.phase !== "teamrun" || m.team.every(t => t.job.closed)), key = `${w}|${m.phase}|${m.error || ""}|${frozen}`; if (frozen && m.drawn === key) return; m.drawn = key; patch(log.children[i * 2 + 1], botHTML(m, w)); });
}

// ── Data and brain pages ────────────────────────────────────────────────────
function drawData() {
  const by = $("by").value, who = $("who").value, col = { group: "Child_Adult", sex: "Gender", ageyear: "CAST(Age AS INT)" }[by], c = new Map();
  $("sql").textContent = `SELECT ${col}, COUNT(*) FROM participants${who === "all" ? "" : ` WHERE Child_Adult = '${who}'`} GROUP BY ${col};`;
  for (const p of D.people) if (who === "all" || p.group === who) { const k = by === "ageyear" ? Math.floor(p.years) : by === "sex" ? ({ M: "Male", F: "Female" }[p.sex] || p.sex) : cap(p.group); c.set(k, (c.get(k) || 0) + 1); }
  const rows = [...c].sort((a, b) => a[0] < b[0] ? -1 : 1), max = Math.max(...rows.map(r => r[1]));
  patch($("counts"), `<div class="bars" style="margin-top:14px">${rows.map(([k, n]) => `<div><span>${esc(k)}</span><span><i style="width:calc((100% - 44px)*${n / max})"></i>${n}</span></div>`).join("")}</div>`);
  const k = $("score").value, p = kidsWith(k), x = p.map(q => q.years), y = p.map(q => q[k]);
  patch($("scorechart"), `<p>${p.length} children have this score. Its rank correlation with age is ${num(spearman(x, y))}${p.length < 40 ? ". That is a small group, so the number is uncertain." : "."}</p>` + scoreChart(k, Math.min(680, $("scorechart").clientWidth)));
}
const fit = (a, w, h) => { const W = scan.shape[a.u], H = scan.shape[a.v], k = Math.min(w / W, h / H); return { k, x: (w - W * k) / 2, y: (h - H * k) / 2 }; }, sheets = [];
const AXES = [{ name: "Side view", u: 1, v: 2, s: 0 }, { name: "Front view", u: 0, v: 2, s: 1 }, { name: "Top view", u: 0, v: 1, s: 2 }];
let at;
function drawSlices() {
  const [nx, ny] = scan.shape;
  AXES.forEach((a, i) => {
    const c = $("cv" + i), W = scan.shape[a.u], H = scan.shape[a.v], d = Math.min(2, devicePixelRatio || 1), w = Math.round(c.clientWidth * d), h = Math.round(c.clientHeight * d); if (!w) return;
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const sheet = sheets[i] ??= Object.assign(document.createElement("canvas"), { width: W, height: H }), o2 = sheet.getContext("2d"), im = o2.createImageData(W, H), p = [0, 0, 0], g = c.getContext("2d"), f = fit(a, w, h); p[a.s] = at[a.s];
    for (let v = 0; v < H; v++) for (let u = 0; u < W; u++) { p[a.u] = u; p[a.v] = H - 1 - v; const x = scan.vox[p[0] + nx * (p[1] + ny * p[2])], o = (v * W + u) * 4; im.data[o] = im.data[o + 1] = im.data[o + 2] = x; im.data[o + 3] = 255; }
    o2.putImageData(im, 0, 0); g.fillStyle = "#000"; g.fillRect(0, 0, w, h); g.imageSmoothingQuality = "high"; g.drawImage(sheet, f.x, f.y, W * f.k, H * f.k);
    g.fillStyle = "rgba(52,211,153,.7)"; g.fillRect(Math.round(f.x + (at[a.u] + .5) * f.k), 0, d, h); g.fillRect(0, Math.round(f.y + (H - .5 - at[a.v]) * f.k), w, d);
    $("sl" + i).value = at[a.s];
  });
}
function drawGrowth() {
  const s = atlas.structures.find(x => x.name === $("struct").value), a = s.mm3[0], b = s.mm3.at(-1);
  patch($("growth"), `<p class="big">${num((b / a - 1) * 100, 0)}% larger</p><p class="muted">${esc(s.name)} at 44 weeks compared with 36, in the average brain for each week.</p>` + growthChart(s, Math.min(680, $("growth").clientWidth)));
}

// ── Page wiring ─────────────────────────────────────────────────────────────
const NAV = [["Imaging", "◉", [["atlas", "Atlas"], ["brain", "Brain viewer"]]], ["Data", "▦", [["data", "Datasets"], ["cohort", "Cohort builder"], ["models", "Model shop"]]], ["Compute", "⌘", [["cluster", "Cluster jobs"], ["notebook", "Notebook"]]], ["Library", "❐", [["papers", "Papers"], ["research", "Deep Research"]]], ["Knowledge", "◆", [["notes", "Notes and graph"], ["embeddings", "Embeddings"], ["memory", "Memory"]]], ["System", "⚙\uFE0E", [["planner", "Calendar and tickets"], ["activity", "Activity"], ["code", "Code and GitHub"], ["abilities", "All abilities"], ["how", "How it works"]]]];
const NAMES = Object.fromEntries(NAV.flatMap(g => g[2]));
const PAGES = ["chat", ...Object.keys(NAMES)], COMMANDS = { graph: "notes", rag: "embeddings", vault: "notes", nv: "brain", surf: "atlas", shop: "models", norm: "cohort", calendar: "planner", tickets: "planner", errors: "activity", flow: "activity", agents: "activity", codegraph: "code", github: "code", toolmenu: "abilities", help: "abilities", datasets: "data" };
function command(text) {
  const [, c, rest] = text.match(/^\/(\S*)\s*(.*)$/s) || [], name = c.toLowerCase(), to = COMMANDS[name] || (PAGES.includes(name) ? name : "");
  if (name === "deepresearch") { location.hash = "research"; if (rest) panels.P.research.start(rest); return true; }
  if (name === "search") { location.hash = "papers"; if (rest) panels.P.papers.search(rest); return true; }
  if (name === "ticket" && rest) { panels.P.planner.addTicket(rest); location.hash = "planner"; return true; }
  if (!to) return false; location.hash = to; return true;
}
const wide = matchMedia("(min-width:1100px)");       // wide screens keep the chat docked beside every page
const page = () => { const h = location.hash.slice(1); return PAGES.includes(h) ? h : wide.matches ? "atlas" : "chat"; };
let tabs = ["atlas", "brain"];                       // open panels, as tabs, like the app
function drawTabs(p) {
  if (p !== "chat" && !tabs.includes(p)) tabs.push(p);
  patch($("tabs"), tabs.map(t => `<span class="tab${t === p ? " on" : ""}"><a href="#${t}"${t === p ? ' aria-current="page"' : ""}>${NAMES[t]}</a><button data-close="${t}" aria-label="Close ${NAMES[t]}">×</button></span>`).join(""));
  $("tabs").querySelector(".on")?.scrollIntoView({ block: "nearest", inline: "nearest" });
}
const stage = p => { if (wide.matches) location.hash = p; };
function draw() {
  if (!D) return; const p = page();
  if (p === "chat" || wide.matches) drawChat();
  if (p === "chat") ; else if (p === "cluster") drawCluster(now()); else if (p === "data") drawData(); else if (p === "brain") { drawSlices(); panels.three.show(); } else if (p === "atlas") { drawGrowth(); panels.three.show(); } else panels.P[p]?.draw?.($(p));
  const busy = cluster.nodes.reduce((s, n) => s + cluster.load(n).cpus, 0);
  patch($("mini"), busy ? `cluster: ${busy} of 8 CPUs busy` : "cluster idle"); $("mini").parentElement.classList.toggle("busy", busy > 0);
}
function route(scroll = true) {
  const p = page(); PAGES.forEach(x => { $(x).hidden = x !== p && !(x === "chat" && wide.matches); }); $("host").hidden = p === "chat"; document.body.classList.toggle("home", p === "chat"); drawTabs(p);
  document.querySelectorAll(".links a").forEach(a => a.hash === "#" + p ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"));
  document.querySelector(`#links details:has(a[href="#${p}"])`)?.setAttribute("open", ""); $("jump").value = p; voice.stop();
  if (scroll) { scrollTo(0, 0); document.querySelector("main").scrollTop = 0; } draw(); if (D) panels.P[p]?.show?.($(p));
}
addEventListener("hashchange", () => { route(); if (location.hash === "#chat" && wide.matches) $("q").focus(); });
wide.addEventListener("change", () => route(false));
let rz; addEventListener("resize", () => { clearTimeout(rz); rz = setTimeout(draw, 120); });
document.addEventListener("click", e => {
  const d = e.target.closest("button")?.dataset; if (!d) return;
  if (d.ask) ask(QUESTIONS[d.ask].q);
  if (d.close) { tabs = tabs.filter(t => t !== d.close); if (page() === d.close) location.hash = tabs.at(-1) || "chat"; else drawTabs(page()); }
  if (d.run) { const m = msgs[d.run]; try { m.job = submit(m.spec); m.phase = "run"; m.error = ""; stage("cluster"); } catch (err) { m.error = err.message; } draw(); }
  if (d.decline) { msgs[d.decline].phase = "declined"; draw(); }
  if (d.team) { const m = msgs[d.team]; try { m.team.forEach(t => { t.job = submit(t.spec); }); m.phase = "teamrun"; m.error = ""; stage("cluster"); } catch (err) { m.team.forEach(t => { if (t.job) { cluster.cancel(t.job, now()).forEach(x => kill(x, "cancelled")); t.job = null; } }); m.error = err.message; } draw(); }
  if (d.goto) { selected = +d.goto; location.hash = "cluster"; setTimeout(() => $("job" + selected)?.scrollIntoView({ block: "start" }), 60); }
  if (d.save) { const j = cluster.jobs.find(x => x.id === +d.save), n = `Job ${j.id} ${j.name}`; saveNote(n, report(j)); panels.openNote(n); location.hash = "notes"; }
  if (d.say) { if (voice.on) voice.stop(); else { const p = [...log_el(d.say).querySelector(".bub").querySelectorAll(":scope>p:not(.fine),:scope>div>p,:scope>ul li")].map(x => x.textContent.trim()).filter(Boolean), why = voice.start(p); if (why) { tip.hidden = false; tip.textContent = why; tip.style.left = "16px"; tip.style.top = "16px"; } } }
  if (d.cancel) { const j = cluster.jobs.find(x => x.id === +d.cancel); cluster.cancel(j, now()).forEach(t => kill(t, "cancelled by you")); step(); }
  if (d.view) { selected = +d.view; draw(); $("job" + selected)?.scrollIntoView({ block: "start" }); }
});
const tip = $("tip");
document.addEventListener("pointermove", e => {
  const t = e.target.closest?.("[data-tip]"); if (!t) { tip.hidden = true; return; }
  tip.hidden = false; tip.textContent = t.dataset.tip;
  tip.style.left = Math.max(8, Math.min(innerWidth - tip.offsetWidth - 8, e.clientX + 14)) + "px"; tip.style.top = Math.max(8, e.clientY - tip.offsetHeight - 12) + "px";
});
$("askform").addEventListener("submit", e => { e.preventDefault(); if (!D) return; ask($("q").value); $("q").value = ""; });
$("jobform").addEventListener("input", syncForm);
$("kind").addEventListener("change", () => { const p = $("kind").value === "predict"; $("perms").value = p ? 250 : 20000; $("array").value = 16; syncForm(); });
$("jobform").addEventListener("submit", e => {
  e.preventDefault(); if (!D) return; const s = readForm(); let bad = formError(s);
  if (!bad) try { selected = submit(s).id; } catch (err) { bad = err.message; }
  $("formerr").textContent = bad ? "Not submitted: " + bad + "." : ""; draw();
});

const opts = (el, o) => { el.innerHTML = o.map(([v, t]) => `<option value="${esc(v)}">${esc(t)}</option>`).join(""); };
async function load(path, as) { const r = await fetch(new URL("../data/" + path, import.meta.url)); if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`); return r[as](); }
$("links").innerHTML = NAV.map(([g, icon, l], i) => `<details${i < 3 ? " open" : ""}><summary><i>${icon}</i>${g}</summary>${l.map(([id, t]) => `<a href="#${id}">${t}</a>`).join("")}</details>`).join("");
$("jump").innerHTML = `<option value="chat">Home and chat</option>` + NAV.map(([g, , l]) => `<optgroup label="${g}">${l.map(([id, t]) => `<option value="${id}">${t}</option>`).join("")}</optgroup>`).join("");
$("jump").addEventListener("change", () => { location.hash = $("jump").value; });
(async () => {
  route();
  try {
    const [d, z, a, sm, sv] = await Promise.all([load("ds000228.json", "json"), load("fisher_z.f32", "arrayBuffer"), load("atlas.json", "json"), load("t1w.json", "json"), load("t1w.u8", "arrayBuffer")]);
    Z = new Float32Array(z); atlas = a; scan = { ...sm, vox: new Uint8Array(sv) }; at = scan.shape.map(n => n >> 1); D = d;
  } catch (err) { $("log").innerHTML = `<p class="err">The demo data did not load (${esc(err.message)}). Check your connection and reload.</p>`; return; }
  opts($("target"), Object.entries(SCORES).map(([k, v]) => [k, cap(v)])); $("target").value = "tom";
  opts($("score"), Object.entries(SCORES).filter(([k]) => k !== "age").map(([k, v]) => [k, cap(v)]));
  opts($("struct"), atlas.structures.map(s => [s.name, s.name])); $("struct").value = "Hippocampus";
  for (const id of ["by", "who", "score"]) $(id).addEventListener("change", drawData);
  $("struct").addEventListener("change", drawGrowth);
  $("slices").innerHTML = AXES.map((a, i) => `<div class="view"><canvas id="cv${i}" role="img" aria-label="${a.name} of the scan"></canvas><label class="vh" for="sl${i}"><b>${a.name}</b></label><input type="range" id="sl${i}" min="0" max="${scan.shape[a.s] - 1}"></div>`).join("");
  AXES.forEach((a, i) => {
    $("sl" + i).addEventListener("input", e => { at[a.s] = +e.target.value; drawSlices(); });
    const move = e => { const b = e.target.getBoundingClientRect(), f = fit(a, b.width, b.height), W = scan.shape[a.u], H = scan.shape[a.v]; at[a.u] = Math.min(W - 1, Math.max(0, Math.floor((e.clientX - b.left - f.x) / f.k))); at[a.v] = Math.min(H - 1, Math.max(0, H - 1 - Math.floor((e.clientY - b.top - f.y) / f.k))); drawSlices(); };
    $("cv" + i).addEventListener("click", move); $("cv" + i).addEventListener("pointermove", e => { if (e.buttons && e.pointerType === "mouse") move(e); });
  });
  panels = makePanels({ D, Z, atlas, SCORES, morphInto: patch, go: p => { location.hash = p; } });
  for (const [id, p] of Object.entries(panels.P)) { $(id).innerHTML = p.html; p.mount?.($(id)); }
  remember(`The demo dataset has ${D.people.length} people`, "A tool returned it, from the catalog");
  $("cmds").innerHTML = ["deepresearch", "search", "ticket", ...PAGES, ...Object.keys(COMMANDS)].sort().map(c => `<option value="/${c}">`).join("");
  $("chips").innerHTML = QUESTIONS.map((q, i) => `<button data-ask="${i}" title="${esc(q.q)}">${esc(q.s)}</button>`).join("");
  syncForm();
  $("newchat").addEventListener("click", () => { msgs.length = 0; $("log").textContent = ""; voice.stop(); if (wide.matches || page() === "chat") draw(); else location.hash = "chat"; $("q").focus(); });
  $("hidechat").addEventListener("click", () => { const off = document.body.classList.toggle("nochat"); $("hidechat").textContent = off ? "⇤ show chat" : "⇥ hide chat"; draw(); });
  $("focus").addEventListener("click", () => { $("focus").setAttribute("aria-pressed", document.body.classList.toggle("focus")); draw(); });
  scrollTo(0, 0); route(false);
})();
