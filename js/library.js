// Examples from a real Neurelle library: open-access papers, saved research runs and the search index over them.
import { esc, int, num } from "./charts.js";
import { log } from "./store.js";

const KIND = { question: "Question", method: "Method", sample: "Sample", finding: "Finding", limit: "Limit", definition: "Definition" };
export const GROUPS = { newborn: ["Newborn brain", "--s1"], method: ["Methods and reliability", "--s2"], child: ["Childhood", "--s3"] };
export const asPaper = p => ({ id: p.doi, title: p.title, authors: p.authors, year: p.year, cites: null, abstract: p.abstract, url: "https://doi.org/" + p.doi, from: p.venue, claims: p.claims, read: p.read });
export const claimsHTML = p => !p.claims?.length ? "" : `<h3>What Neurelle noted</h3><ul class="claims">${p.claims.map(c => `<li><span class="tag kind">${KIND[c.k]}</span><div>${esc(c.t)}<blockquote>“${esc(c.q)}” <span class="muted">PDF page ${c.p}</span></blockquote></div></li>`).join("")}</ul><p class="fine">${p.claims.length} of ${p.read} notes a model took while reading the whole paper. Each quote was checked against the paper's text. The paper is CC BY.</p>`;

export function paperNotes(papers) {                // the same notes, as linked Markdown for the graph
  const hub = { newborn: "Newborn imaging", method: "Reliable results", child: "Theory of mind" }, out = {}, read = papers.filter(p => p.claims.length);
  for (const p of read) out[p.short] = `# ${p.short}\n\n[${p.title.replace(/[[\]]/g, "")}](https://doi.org/${p.doi}), ${p.venue}.\n\n${p.claims.slice(0, 4).map(c => `- ${c.t}`).join("\n")}\n\nTopic: [[${hub[p.group]}]]`;
  const links = g => read.filter(p => p.group === g).map(p => `- [[${p.short}]]`).join("\n");
  out["Newborn imaging"] = `# Newborn imaging\n\nScanning babies in their first weeks, and what the scans can predict.\n\n${links("newborn")}\n\nSee [[Connectivity basics]].`;
  out["Reliable results"] = `# Reliable results\n\nWhy two teams can get different answers from the same scans, and how to tell which to trust.\n\n${links("method")}\n\nSee [[Connectivity basics]].`;
  return out;
}

export const runRow = (r, i) => `<li><button class="link" data-xrun="${i}">${esc(r.title)}</button><span class="muted">${esc(r.date)}. Found ${int(r.found)} sources, read ${r.read}, ${r.minutes} minutes.</span></li>`;
export function runHTML(r) {
  const cite = n => `<a href="${esc(r.sources[n - 1].url)}" target="_blank" rel="noopener" aria-label="Source ${n}: ${esc(r.sources[n - 1].title)}">[${n}]</a>`;
  return `<div class="panel prose" id="xrun"><h2>${esc(r.title)}</h2><p class="muted">${esc(r.question)}</p><div class="stats four">${[["Sources found", int(r.found)], ["Judged relevant", int(r.relevant)], ["Read in detail", r.read], ["Quotes checked", `${r.quotes} kept, ${r.dropped} cut`]].map(([l, v]) => `<div><span class="muted">${l}</span><b>${v}</b></div>`).join("")}</div>
    <details><summary>What it searched for</summary><ul class="steps plain">${r.plan.map(x => `<li class="ok">${esc(x)}</li>`).join("")}</ul></details>
    ${r.sections.map(s => `<h3>${esc(s.h)}</h3><ul>${s.items.map(([t, c]) => `<li>${esc(t)} ${c.map(cite).join(" ")}</li>`).join("")}</ul>`).join("")}
    <h3>Sources</h3><ol>${r.sources.map(s => `<li><a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.title)}</a>${s.year ? ` (${s.year})` : ""}</li>`).join("")}</ol>
    <p class="fine">A real run from ${esc(r.date)}, shortened for this page. A model wrote the full report. Check the source before relying on a number.</p></div>`;
}

// ── Embeddings: each passage is 768 numbers, flattened here to the two directions that vary most ──
export function embeddingsPanel({ head, morphInto, papers }) {
  let E = null, state = "idle", sel = null, query = 0, hover = null; const off = new Set(), q = (r, s) => r.querySelector(s);
  const where = p => `${esc(papers()[p[2]].short)}${p[3] ? `, ${esc(p[3])}` : ""}, PDF page ${p[4]}`;
  const hit = (j, s) => `<li><button class="link" data-pt="${j}">${where(E.points[j])}</button><span class="sim" aria-label="similarity ${num(s, 2)}"><i style="width:${Math.round(s * 100)}%"></i>${num(s, 2)}</span><p>${esc(E.points[j][5])}</p></li>`;
  const tip = () => document.getElementById("emtip");
  function paint(r) {
    const cv = q(r, "#emap"); if (!cv || !E || !cv.clientWidth) return; const W = cv.clientWidth, H = cv.clientHeight, k = devicePixelRatio || 1; cv.width = W * k; cv.height = H * k;
    const c = cv.getContext("2d"), css = getComputedStyle(document.documentElement), col = Object.fromEntries(Object.entries(GROUPS).map(([g, [, v]]) => [g, css.getPropertyValue(v).trim()])), ink = css.getPropertyValue("--text").trim(); c.scale(k, k);
    const at = p => [W / 2 + p[0] * (W / 2 - 12), H / 2 - p[1] * (H / 2 - 12)], g = p => papers()[p[2]].group;
    E.points.forEach(p => { if (off.has(g(p))) return; const [x, y] = at(p); c.globalAlpha = .62; c.fillStyle = col[g(p)]; c.beginPath(); c.arc(x, y, 2.7, 0, 7); c.fill(); });
    c.globalAlpha = 1; const ring = (j, n) => { const p = E.points[j]; if (!p || off.has(g(p))) return; const [x, y] = at(p); c.beginPath(); c.arc(x, y, n, 0, 7); c.fillStyle = col[g(p)]; c.fill(); c.lineWidth = 2; c.strokeStyle = ink; c.stroke(); };
    if (sel != null) { E.points[sel][6].forEach(([j]) => ring(j, 5)); ring(sel, 7.5); } else E.queries[query].hits.forEach(([j], i) => ring(j, i ? 5 : 7.5)); if (hover != null) ring(hover, 6);
  }
  return {
    html: head("Embeddings", "How Neurelle searches by meaning. Every passage is turned into a list of numbers, so passages about similar things land close together.") + `<div id="ebody"></div>`,
    async show(r) { if (state !== "idle") return; state = "busy"; this.draw(r); const t = performance.now(); try { const x = await fetch("data/embeddings.json"); if (!x.ok) throw new Error("HTTP " + x.status); E = await x.json(); state = "ok"; log("rag.load", `${E.passages} passages`, performance.now() - t); } catch (e) { state = "idle"; log("rag.load", e.message, performance.now() - t, false); morphInto(q(r, "#ebody"), `<p class="err" role="alert">The index did not load. Check your connection and reopen this page.</p>`); return; } this.draw(r); },
    draw(r) {
      const host = q(r, "#ebody"); if (!E || !papers()) { morphInto(host, `<p class="muted">Loading the index…</p>`); return; }
      const P = papers(), Q = E.queries[query], s = sel == null ? null : E.points[sel];
      morphInto(host, `<div class="stats four">${[["Passages", int(E.passages)], ["Papers", P.length], ["Numbers per passage", E.dim], ["Model", "arctic-embed-m"]].map(([l, v]) => `<div><span class="muted">${l}</span><b>${v}</b></div>`).join("")}</div>
        <div class="panel"><h2>Search by meaning</h2><div class="pick">${E.queries.map((x, i) => `<button data-eq="${i}" aria-pressed="${sel == null && i === query}">${esc(x.q)}</button>`).join("")}</div></div>
        <div class="panel"><h2>The map</h2><div class="emwrap"><canvas id="emap" role="img" aria-label="Map of ${int(E.passages)} passages. The passages listed below are circled."></canvas><div id="emtip" hidden></div></div><div class="legend">${Object.entries(GROUPS).map(([g, [n, v]]) => `<button class="small" data-eg="${g}" aria-pressed="${!off.has(g)}"><i style="background:var(${v})"></i>${n}</button>`).join("")}</div><p class="fine">Select a dot to see its passage. The map keeps ${num(E.explained * 100, 0)}% of the variation, so dots that look close are not always the closest matches. The search uses all ${E.dim} numbers.</p></div>
        <div class="panel" id="ehits">${s ? `<h2>Selected passage</h2><p class="muted">${where(s)}</p><blockquote>${esc(s[5])}</blockquote><h3>Closest in meaning</h3><ol class="hits">${s[6].map(([j, v]) => hit(j, v)).join("")}</ol><button class="small" data-eq="${query}">Back to the search</button>` : `<h2>Best matches</h2><ol class="hits">${Q.hits.map(([j, v]) => hit(j, v)).join("")}</ol><p class="fine">Similarity runs up to 1. These are real results, worked out ahead of time with the app's own model, so you cannot type a new question here.</p>`}</div>
        <div class="panel"><h2>What is indexed</h2><ul class="list">${P.map(p => `<li><span>${esc(p.short)}<br><span class="muted">${esc(p.title)}</span></span><span class="muted">${int(p.passages)}</span></li>`).join("")}</ul><p class="fine">All open access, CC BY. Reference lists, author lists and funding notes are left out.</p></div>`);
      paint(r);
    },
    mount(r) {
      const near = e => { const cv = q(r, "#emap"), b = cv.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top; let best = null, d0 = 196; E.points.forEach((p, i) => { if (off.has(papers()[p[2]].group)) return; const d = (b.width / 2 + p[0] * (b.width / 2 - 12) - x) ** 2 + (b.height / 2 - p[1] * (b.height / 2 - 12) - y) ** 2; if (d < d0) { d0 = d; best = i; } }); return [best, x, y, b.width]; };
      r.addEventListener("pointermove", e => { if (e.target.id !== "emap") return; const [i, x, y, w] = near(e); if (i !== hover) { hover = i; paint(r); } const t = tip(); t.hidden = i == null; if (i != null) { t.innerHTML = `<b>${where(E.points[i])}</b><br>${esc(E.points[i][5].slice(0, 110))}…`; t.style.left = Math.max(0, Math.min(x + 12, w - 250)) + "px"; t.style.top = y + 14 + "px"; } });
      r.addEventListener("pointerout", e => { if (e.target.id !== "emap") return; hover = null; tip().hidden = true; paint(r); });
      r.addEventListener("click", e => {
        if (e.target.id === "emap") { const [i] = near(e); if (i == null) return; sel = i; hover = null; tip().hidden = true; this.draw(r); return; }
        const d = e.target.closest("button")?.dataset; if (!d) return;
        if (d.eq != null) { query = +d.eq; sel = null; log("rag.search", E.queries[query].q); } else if (d.pt != null) sel = +d.pt; else if (d.eg) off.has(d.eg) ? off.delete(d.eg) : off.add(d.eg); else return;
        this.draw(r); if (d.pt != null) q(r, "#ehits").scrollIntoView({ block: "nearest" });
      });
      document.getElementById("theme").addEventListener("click", () => requestAnimationFrame(() => paint(r)));
    },
  };
}
