// Every panel beyond Chat, Cluster, Data and Brain. Each is { title, html, mount(root), show? }.
import { esc, num, int, scatter, histogram } from "./charts.js";
import { EDGES, edgeList, mean } from "./stats.js";
import { get, set, clearAll, log, events, facts, remember, retire } from "./store.js";
import { pubmed, pubmedIds, pubmedRecords, crossref, sentences, terms, score, finding, PLAN } from "./papers.js";
import { asPaper, claimsHTML, paperNotes, runRow, runHTML, embeddingsPanel } from "./library.js";
import { parseWhen } from "./when.js";
import { layout } from "./graph.js";
import { atlasView, connectomeView, GROUP_COLORS } from "./brain3d.js";

const q = (r, s) => r.querySelector(s), head = (t, p) => `<header><h1>${t}</h1><p>${p}</p></header>`;
const err = e => esc(e.name === "TimeoutError" ? "the service took too long to answer" : e.message || String(e));
export function download(name, text, type = "text/markdown") { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }

// ── Reading aloud, with on-device voices only ───────────────────────────────
export const voice = {
  parts: [], i: 0, on: false, mark: null,
  start(parts, mark = () => {}, from = 0) {
    this.stop(); const S = window.speechSynthesis, v = S?.getVoices().filter(x => x.localService) || [];
    if (!v.length) return "This browser has no on-device voice, so reading aloud is off. Online voices are never used.";
    Object.assign(this, { parts, i: from, on: true, mark, voice: v.find(x => /^en/i.test(x.lang) && x.default) || v.find(x => /^en/i.test(x.lang)) || v[0] }); this.say(); log("listen.read_aloud", `${parts.length} sentences, voice ${this.voice.name}`); return "";
  },
  say() { const u = new SpeechSynthesisUtterance(this.parts[this.i]), k = this.run = {}; u.voice = this.voice; this.mark(this.i); u.onend = () => { if (this.run !== k || !this.on) return; if (++this.i < this.parts.length) this.say(); else this.stop(); }; speechSynthesis.speak(u); },
  skip(d) { if (!this.on) return; this.run = null; speechSynthesis.cancel(); this.i = Math.max(0, Math.min(this.parts.length - 1, this.i + d)); this.say(); },
  stop() { this.run = null; if (this.on) { speechSynthesis.cancel(); this.on = false; this.mark(-1); } },
};
window.speechSynthesis?.getVoices();

// ── Notes ───────────────────────────────────────────────────────────────────
const SEED = {
  "Demo dataset": "# Demo dataset\n\nPublic fMRI of 122 children aged 3 to 12 and 33 adults watching a short animated film (OpenNeuro ds000228, CC0).\n\n- Analyses: [[Connectivity basics]], [[Theory of mind]]\n- Regions: [[MSDL atlas]]\n- Next: [[Questions to try]]",
  "Connectivity basics": "# Connectivity basics\n\nFunctional connectivity is how similarly two brain regions' signals rise and fall over time, usually a correlation.\n\n- Regions come from an atlas, here the [[MSDL atlas]].\n- One matrix per person. Compare groups or relate it to age. See [[Demo dataset]].",
  "MSDL atlas": "# MSDL atlas\n\n39 regions, built from resting-state data. Used for the connectivity in [[Connectivity basics]].",
  "Theory of mind": "# Theory of mind\n\nUnderstanding that other people have beliefs and feelings different from yours. The [[Demo dataset]] has a theory-of-mind score for the children.\n\nTry predicting it from connectivity: see [[Questions to try]].",
  "Questions to try": "# Questions to try\n\n- [ ] Do children and adults differ in connectivity? ([[Connectivity basics]])\n- [ ] Does connectivity predict age?\n- [ ] Does it predict [[Theory of mind]], or is that chance?",
};
export const notes = () => get("notes", SEED);
export function saveNote(title, text) { const n = { ...notes() }; n[title] = text; set("notes", n); log("write_note", title); }
export function markdown(s) {
  const inline = t => esc(t).replace(/\[\[([^\]]+)\]\]/g, (_, n) => `<a href="#notes" data-note="${n}">${n}</a>`).replace(/\[([^\]]+)\]\((https:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>').replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>").replace(/`([^`]+)`/g, "<code>$1</code>");
  let out = "", list = false; const close = () => { if (list) { out += "</ul>"; list = false; } };
  for (const l of s.split("\n")) {
    const h = l.match(/^(#{1,3})\s+(.*)/), b = l.match(/^[-*]\s+(?:\[( |x)\]\s+)?(.*)/);
    if (b) { if (!list) { out += "<ul>"; list = true; } out += `<li>${l.match(/\[( |x)\]/) ? (b[1] === "x" ? "☑ " : "☐ ") : ""}${inline(b[2])}</li>`; continue; }
    close(); if (h) out += `<h${h[1].length + 1}>${inline(h[2])}</h${h[1].length + 1}>`; else if (l.startsWith("> ")) out += `<blockquote>${inline(l.slice(2))}</blockquote>`; else if (l.trim()) out += `<p>${inline(l)}</p>`;
  }
  close(); return out;
}
function graphSVG(nodes, edges, w, attr) {
  const h = Math.max(300, Math.min(440, w * .62)), { p, E } = layout(nodes, edges, w, h);
  const boxes = [], ly = nodes.map((n, i) => { const r = n.r || 8, half = n.id.length * 3.3 + 3, tries = [r + 14, -r - 6, r + 27, -r - 19], hits = d => { const y = p[i].y + d; return y < 11 || y > h - 3 ? 9 : boxes.filter(b => Math.abs(b.x - p[i].x) < b.half + half && Math.abs(b.y - y) < 12).length; }, d = tries.reduce((m, t) => hits(t) < hits(m) ? t : m); boxes.push({ x: p[i].x, y: p[i].y + d, half }); return d; });   // labels that would collide move above their dot
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="group" aria-label="Graph of ${nodes.length} linked items">${E.map(([a, b]) => `<line x1="${p[a].x}" y1="${p[a].y}" x2="${p[b].x}" y2="${p[b].y}" stroke="var(--line)" stroke-width="1.5"/>`).join("")}${nodes.map((n, i) => `<g class="gn" tabindex="0" role="button" ${attr}="${esc(n.id)}" aria-label="${esc(n.id)}"><circle cx="${p[i].x}" cy="${p[i].y}" r="${n.r || 8}" fill="${n.color || "var(--pink)"}" stroke="var(--alt)" stroke-width="2"/><text class="k" x="${p[i].x}" y="${p[i].y + ly[i]}" text-anchor="middle">${esc(n.label || (n.id.length > 24 ? n.id.slice(0, 23) + "…" : n.id))}</text></g>`).join("")}</svg>`;
}

export const ABILITIES = [
  ["Ask", "Questions in plain English", "scripted", "chat", "Ask about the data and get a number, a figure and the caveats."],
  ["Ask", "Run card", "works", "chat", "Every answer lists the steps it took. Jobs show live progress and can be stopped."],
  ["Ask", "Slash commands", "works", "chat", "Type /cluster, /deepresearch, /notes and more in the chat box."],
  ["Ask", "Parallel agents", "scripted", "chat", "Give three workers their own brief and get one combined report. Here each worker is a set of cluster jobs, not a model."],
  ["Ask", "Memory with provenance", "works", "memory", "Each fact says how it is known. Corrections retire the old fact instead of deleting it."],
  ["Ask", "Read answers aloud", "works", "chat", "On-device voices only."],
  ["Ask", "Fork a chat to a second model", "full", "", "Copies a chat and gives another model a task there."],
  ["Read and write", "Literature search", "works", "papers", "Live results from PubMed and Crossref."],
  ["Read and write", "Deep Research", "works", "research", "Plans questions, searches in parallel, ranks sources and quotes them word for word. The full app also writes a briefing with Claude."],
  ["Read and write", "Papers and highlights", "works", "papers", "Keep a reading list and highlight sentences. The full app reads whole PDFs."],
  ["Read and write", "Search by meaning", "works", "embeddings", "A map of every indexed passage and its closest matches. Questions here are worked out ahead of time."],
  ["Read and write", "Listen", "works", "papers", "Read aloud, with sentence skipping. The full app adds two-host audio overviews."],
  ["Read and write", "Notes", "works", "notes", "Linked markdown notes. The full app edits an Obsidian vault."],
  ["Read and write", "Knowledge graph", "works", "notes", "See how notes link together."],
  ["Read and write", "Reports and documents", "works", "cluster", "Save any result as a note, then download it."],
  ["Data and imaging", "Data catalog", "works", "data", "Count and group records, with the query shown."],
  ["Data and imaging", "Cohort builder", "works", "cohort", "Filter people and get counts only, with small groups hidden."],
  ["Data and imaging", "Subject vs cohort", "works", "cohort", "One person's scores against others of a similar age."],
  ["Data and imaging", "Brain scans", "works", "brain", "Three linked slices through a public scan. The full app adds surfaces and 3D rendering."],
  ["Data and imaging", "3D newborn atlas", "works", "atlas", "Turn it, click a region, isolate a lobe."],
  ["Data and imaging", "Connectome", "works", "brain", "The strongest connections drawn in 3D."],
  ["Data and imaging", "Tractography", "full", "", "An MRtrix3 pipeline that runs on the cluster and needs raw diffusion scans."],
  ["Compute", "Cluster jobs", "simulated", "cluster", "Submit, watch and cancel array jobs against an allocation. The scheduler is simulated and the analysis is real."],
  ["Compute", "Model shop", "works", "models", "Compare prediction models with the age-only baseline."],
  ["Compute", "Notebook", "works", "notebook", "Run cells against the data, with variables kept between cells. The full app runs Python on a cluster node."],
  ["Compute", "Cluster files and scripts", "full", "", "Browse, edit and search files on the cluster."],
  ["Compute", "Dataset transfers", "full", "", "Bring a public dataset onto the cluster after you approve a plan."],
  ["Workspace", "Calendar and tickets", "works", "planner", "Add events in plain English and file ideas."],
  ["Workspace", "Activity, errors and flow", "works", "activity", "Every tool call with its time and outcome."],
  ["Workspace", "Code graph", "works", "code", "This demo's own source as a map."],
  ["Workspace", "GitHub", "works", "code", "Read-only view of public repositories."],
  ["Workspace", "Web search and browser", "full", "", "Cited web search, and a separate browser the assistant can drive."],
  ["Workspace", "Desktop bar and focus sessions", "full", "", "Ask from any app with a shortcut, and get a nudge when you drift."],
  ["Workspace", "Local and cluster models", "full", "", "Open models take private sub-tasks so data stays off the cloud."],
  ["Workspace", "Plugins and MCP servers", "full", "", "Add tools by dropping in a folder or connecting a server."],
];
const TAG = { works: "Works here", scripted: "Scripted", simulated: "Simulated", full: "Full app only" };

export function makePanels(ctx) {
  const { D, Z, atlas, SCORES, morphInto, go } = ctx, PAIRS = edgeList(), cap = s => s[0].toUpperCase() + s.slice(1);
  let openNote = "Demo dataset", editing = false, found = [], reading = null, run = null, EX = null, openRun = null;
  const library = () => get("library", []);

  const readerHTML = p => {
    const marks = new Set(get("marks", {})[p.id] || []), s = sentences(p.abstract);
    return `<div class="panel" id="reader"><h2>${esc(p.title)}</h2><p class="muted">${esc(p.authors.length > 140 ? p.authors.slice(0, 140) + "…" : p.authors)}${p.year ? ` (${esc(p.year)})` : ""}</p>${s.length ? `<div class="acts" style="margin-bottom:12px"><button class="small" data-listen="play">Read aloud</button><button class="small" data-listen="back">Back a sentence</button><button class="small" data-listen="next">Skip a sentence</button><button class="small" data-listen="stop">Stop</button></div><p id="voicemsg" class="err"></p><p class="abs">${s.map((x, i) => `<span class="sen${marks.has(i) ? " hl" : ""}" data-sen="${i}" tabindex="0" role="button" aria-pressed="${marks.has(i)}">${esc(x)}</span> `).join("")}</p><p class="fine">Select a sentence to highlight it. Highlights are kept in this browser.</p>` : `<p>This record has no abstract.</p>`}<p><a href="${esc(p.url)}" target="_blank" rel="noopener">Open the paper</a></p>${claimsHTML(p)}</div>`;
  };
  const paperRow = (p, i, from) => `<li><button class="link" data-read="${from}:${i}">${esc(p.title)}</button><span class="muted">${esc(p.authors.split(",")[0])}${p.authors.includes(",") ? " and others" : ""}${p.year ? ", " + esc(p.year) : ""}. ${p.cites == null ? "" : `Cited ${int(p.cites)} ${p.cites === 1 ? "time" : "times"}. `}${esc(p.from)}.</span><span class="acts"><button class="small" data-keep="${from}:${i}">${library().some(x => x.id === p.id) ? "Remove from reading list" : "Add to reading list"}</button></span></li>`;
  const pick = k => { const [a, i] = k.split(":"); return (a === "found" ? found : a === "lib" ? library() : a === "ex" ? (EX?.papers || []).map(asPaper) : run?.sources || [])[+i]; };

  const P = {};
  P.papers = {
    html: head("Papers", "Search the research literature live, keep a reading list, highlight and listen. Searches go to PubMed, iCite (citation counts) and Crossref.") +
      `<form id="pform" class="panel row"><div class="grow"><label for="pq">Search for papers</label><input id="pq" value="theory of mind development fMRI" maxlength="200"></div><button class="go">Search</button></form><p id="perr" class="err" role="alert"></p><div id="presults"></div><div id="preader"></div><div class="panel"><h2>From a real Neurelle library</h2><div id="pex"></div></div><div class="panel"><h2>Reading list</h2><div id="plib"></div></div>`,
    draw(r) {
      morphInto(q(r, "#presults"), found.length ? `<div class="panel"><h2>${found.length} papers</h2><ul class="papers">${found.map((p, i) => paperRow(p, i, "found")).join("")}</ul></div>` : "");
      morphInto(q(r, "#pex"), EX ? `<p class="muted">${EX.papers.length} open-access papers. The first ones come with notes Neurelle took while reading them.</p><ul class="papers">${EX.papers.map((p, i) => [p, i]).sort((a, b) => !!b[0].claims.length - !!a[0].claims.length).map(([p, i]) => paperRow(asPaper(p), i, "ex")).join("")}</ul>` : `<p class="muted">Loading…</p>`);
      const l = library(); morphInto(q(r, "#plib"), l.length ? `<ul class="papers">${l.map((p, i) => paperRow(p, i, "lib")).join("")}</ul>` : `<p class="muted">Nothing saved yet.</p>`);
    },
    async search(text) {
      const r = document.getElementById("papers"), b = q(r, "#pform button"); q(r, "#pq").value = text; q(r, "#perr").textContent = ""; b.disabled = true; b.textContent = "Searching…";
      const t = performance.now(), res = await Promise.allSettled([pubmed(text, 12), crossref(text, 12)]), seen = new Set(), ts = terms(text);
      ["PubMed", "Crossref"].forEach((n, i) => log("literature.search", `${n}: ${res[i].status === "fulfilled" ? res[i].value.length + " papers" : err(res[i].reason)}`, performance.now() - t, res[i].status === "fulfilled"));
      found = res.flatMap(x => x.status === "fulfilled" ? x.value : []).filter(p => !seen.has(p.id) && seen.add(p.id)).map(p => ({ ...p, s: score(p, ts) })).sort((a, b) => b.s - a.s).slice(0, 12);
      const bad = ["PubMed", "Crossref"].filter((_, i) => res[i].status === "rejected");
      q(r, "#perr").textContent = bad.length === 2 ? "Neither paper service answered. Check your connection and try again." : bad.length ? `${bad[0]} did not answer, so these come from one source.` : found.length ? "" : "No papers matched. Try fewer words.";
      b.disabled = false; b.textContent = "Search"; this.draw(r);
    },
    mount(r) { q(r, "#pform").addEventListener("submit", e => { e.preventDefault(); const t = q(r, "#pq").value.trim(); if (t) this.search(t); }); },
  };
  P.research = {
    html: head("Deep Research", "Give it a topic. It plans four questions, searches for each in parallel, ranks what it finds, and builds a briefing from exact quotes. Live runs on this page use no model. The saved runs came from the full app, where a model reads the sources and writes the report.") +
      `<form id="rform" class="panel row"><div class="grow"><label for="rq">Topic</label><input id="rq" value="functional connectivity development in children" maxlength="200"></div><button class="go">Start research</button></form><div id="rrun"></div><div class="panel"><h2>Saved runs</h2><div id="rex"></div></div><div id="rsaved"></div>`,
    draw(r) {
      morphInto(q(r, "#rex"), EX ? `<ul class="papers">${EX.runs.map(runRow).join("")}</ul>` : `<p class="muted">Loading…</p>`); morphInto(q(r, "#rsaved"), openRun ? runHTML(openRun) : "");
      if (!run) return;
      const li = run.steps.map(s => `<li class="${s.state}">${esc(s.text)}</li>`).join("");
      morphInto(q(r, "#rrun"), `<div class="panel"><h2>${esc(run.topic)}</h2><ul class="steps plain">${li}</ul>${run.done ? (run.sources.length ? `<div class="acts"><button data-rsave="1">Save to notes</button><button data-rdown="1">Download as Markdown</button></div>` : `<p class="err">No usable sources came back. Try a broader topic, or check your connection.</p>`) : ""}</div>` +
        (run.done && run.sources.length ? `<div class="panel prose"><h2>Briefing</h2>${run.sections.map(s => `<h3>${esc(s.q)}</h3>${s.items.length ? `<ul>${s.items.map(x => `<li>“${esc(x.quote)}” <button class="link" data-read="run:${x.n - 1}">[${x.n}]</button></li>`).join("")}</ul>` : `<p class="muted">No clear finding in the abstracts for this question.</p>`}`).join("")}</div><div class="panel"><h2>Sources</h2><ol class="papers">${run.sources.map((p, i) => paperRow(p, i, "run")).join("")}</ol></div><div id="rreader"></div>` : ""));
    },
    async start(topic) {
      const r = document.getElementById("research"), b = q(r, "#rform button"), ts = terms(topic), t0 = performance.now(); if (b.disabled) return; q(r, "#rq").value = topic; b.disabled = true; b.textContent = "Researching…";
      const me = run = { topic, sources: [], sections: [], done: false, steps: [{ text: "Plan four questions", state: "ok" }, ...PLAN.map(([n]) => ({ text: `${n} Searching…`, state: "now" })), { text: "Rank sources and check quotes", state: "wait" }] }; this.draw(r);
      const clean = topic.replace(/["():\\]/g, " ");
      const ids = await Promise.all(PLAN.map(async ([n, f], i) => { const t = performance.now(), s = me.steps[i + 1]; try { const x = await pubmedIds(f(clean), 12); s.text = `${n} ${x.length} papers`; s.state = "ok"; log("research.search", `${n} ${x.length} papers`, performance.now() - t); this.draw(r); return x; } catch (e) { s.text = `${n} The search failed: ${err(e)}`; s.state = "bad"; log("research.search", n + " " + err(e), performance.now() - t, false); this.draw(r); return []; } }));
      const last = me.steps.at(-1), all = [...new Set(ids.flat())]; last.text = `Reading ${all.length} abstracts…`; last.state = "now"; this.draw(r);
      let recs; try { recs = new Map((await pubmedRecords(all)).map(p => [p.pmid, p])); } catch (e) { recs = new Map(); last.text = "The abstracts could not be read: " + (e.message || e); last.state = "bad"; log("research.read", err(e), 0, false); }
      const got = ids.map(l => l.map(i => recs.get(i)).filter(Boolean));
      const used = new Map(); let checked = 0;
      me.sections = PLAN.map(([n], i) => { const items = []; for (const p of got[i].map(p => ({ ...p, s: score(p, ts) })).sort((a, b) => b.s - a.s)) { if (items.length === 3) break; if (used.has(p.id)) continue; const quote = finding(p, ts); if (!quote || !p.abstract.includes(quote)) continue; checked++; used.set(p.id, p); items.push({ quote, n: used.size }); } return { q: n, items }; });
      me.sources = [...used.values()]; if (last.state !== "bad") Object.assign(last, { text: `Ranked ${new Set(got.flat().map(p => p.id)).size} papers, kept ${me.sources.length}, and checked ${checked} quotes against their abstracts`, state: "ok" }); me.done = true;
      log("research.brief", `${topic}: ${me.sources.length} sources`, performance.now() - t0); b.disabled = false; b.textContent = "Start research"; this.draw(r);
    },
    markdown: () => `# ${run.topic}\n\nBuilt from abstracts on PubMed. Quotes are word for word.\n\n${run.sections.map(s => `## ${s.q}\n\n${s.items.map(x => `- "${x.quote}" [${x.n}]`).join("\n") || "No clear finding."}`).join("\n\n")}\n\n## Sources\n\n${run.sources.map((p, i) => `- ${i + 1}. [${p.title.replace(/[[\]]/g, "")}](${p.url}) ${p.year}`).join("\n")}\n`,
    mount(r) { q(r, "#rform").addEventListener("submit", e => { e.preventDefault(); const t = q(r, "#rq").value.trim(); if (t) this.start(t); }); },
  };
  P.notes = {
    html: head("Notes and knowledge graph", "Markdown notes that link to each other with [[double brackets]]. They stay in this browser.") + `<div class="panel"><h2>Knowledge graph</h2><div id="ngraph"></div></div><div class="side"><div class="panel"><label for="nsearch">Search notes</label><input id="nsearch"><ul id="nlist" class="list"></ul><button id="nnew">New note</button></div><div class="panel" id="nview"></div></div>`,
    draw(r) {
      const n = notes(), s = q(r, "#nsearch").value.toLowerCase(), names = Object.keys(n); if (!(openNote in n)) openNote = names[0] || "";
      morphInto(q(r, "#nlist"), names.filter(k => (k + n[k]).toLowerCase().includes(s)).map(k => `<li><button class="link" data-note="${esc(k)}"${k === openNote ? ' aria-current="true"' : ""}>${esc(k)}</button></li>`).join("") || `<li class="muted">No matching notes.</li>`);
      const edges = names.flatMap(a => [...n[a].matchAll(/\[\[([^\]]+)\]\]/g)].map(m => [a, m[1]]));
      morphInto(q(r, "#ngraph"), names.length ? graphSVG(names.map(k => ({ id: k, r: k === openNote ? 11 : 8, color: k === openNote ? "var(--green)" : "var(--pink)" })), edges, Math.max(280, q(r, "#ngraph").clientWidth), "data-note") : "");
      if (!editing) morphInto(q(r, "#nview"), openNote ? `<div class="acts"><button class="small" data-n="edit">Edit</button><button class="small" data-n="down">Download</button><button class="small" data-n="del">Delete</button></div><div class="md">${markdown(n[openNote])}</div>` : `<p class="muted">No notes yet.</p>`);
    },
    edit(r, title, text) { editing = true; q(r, "#nview")._html = null; q(r, "#nview").innerHTML = `<label for="ntitle">Title</label><input id="ntitle" maxlength="80"><label for="ntext">Markdown</label><textarea id="ntext" rows="12"></textarea><p class="err" id="nerr"></p><div class="acts"><button class="go" data-n="save">Save</button><button data-n="cancel">Cancel</button></div>`; q(r, "#ntitle").value = title; q(r, "#ntext").value = text; q(r, "#ntitle").dataset.old = title; q(r, "#ntitle").focus(); },
    mount(r) {
      q(r, "#nsearch").addEventListener("input", () => this.draw(r)); q(r, "#nnew").addEventListener("click", () => this.edit(r, "", ""));
      r.addEventListener("click", e => {
        const a = e.target.closest("[data-n]")?.dataset.n; if (!a) return; const n = { ...notes() };
        if (a === "edit") return this.edit(r, openNote, n[openNote]);
        if (a === "down") return download(openNote.replace(/[^\w -]/g, "") + ".md", n[openNote]);
        if (a === "del") { if (!confirm(`Delete the note "${openNote}"?`)) return; delete n[openNote]; set("notes", n); openNote = ""; }
        if (a === "save") { const t = q(r, "#ntitle").value.trim().replace(/[[\]]/g, ""), old = q(r, "#ntitle").dataset.old; if (!t) { q(r, "#nerr").textContent = "Give the note a title."; return; } if (t !== old && t in n) { q(r, "#nerr").textContent = "Another note already has that title."; return; } const text = q(r, "#ntext").value; if (old && old !== t) { delete n[old]; for (const k in n) n[k] = n[k].replaceAll(`[[${old}]]`, `[[${t}]]`); } set("notes", n); saveNote(t, text); openNote = t; editing = false; }
        if (a === "cancel") editing = false;
        q(r, "#nview")._html = null; q(r, "#nview").innerHTML = editing ? q(r, "#nview").innerHTML : ""; this.draw(r);
      });
    },
  };
  const inCohort = r => { const v = id => q(r, id).value, lo = +v("#cmin"), hi = +v("#cmax"), need = [...r.querySelectorAll("[data-need]:checked")].map(x => x.dataset.need); return D.people.filter(p => p.years >= lo && p.years <= hi && (v("#csex") === "all" || p.sex === v("#csex")) && need.every(k => p[k] != null)); };
  const few = n => n > 0 && n < 5 ? "fewer than 5" : int(n);
  P.cohort = {
    html: head("Cohort", "Choose people by what you need from them, and get counts only. Groups smaller than 5 are hidden, the same rule the full app uses for private data.") +
      `<div class="two"><div class="panel"><h2>Who to include</h2><div class="grid2"><div><label for="cmin">Youngest (years)</label><input id="cmin" type="number" min="0" max="60" value="3"></div><div><label for="cmax">Oldest (years)</label><input id="cmax" type="number" min="0" max="60" value="13"></div></div><label for="csex">Sex</label><select id="csex"><option value="all">Any</option><option value="F">Female</option><option value="M">Male</option></select><fieldset><legend>Must have a score for</legend>${Object.entries(SCORES).filter(([k]) => k !== "age").map(([k, v]) => `<label class="check"><input type="checkbox" data-need="${k}"> ${esc(cap(v))}</label>`).join("")}</fieldset></div><div class="panel"><h2>Result</h2><div id="cres"></div></div></div><div class="panel"><h2>One person against their peers</h2><p class="muted">Scores for a public participant, compared with children within one year of their age.</p><div class="controls"><div><label for="csub">Participant</label><select id="csub">${D.people.filter(p => p.group === "child").map(p => `<option value="${esc(p.id)}">${esc(p.id)} (age ${num(p.years, 1)})</option>`).join("")}</select></div></div><div id="cnorm"></div></div>`,
    draw(r) {
      const c = inCohort(r), bands = [[0, 4, "Under 4"], [4, 6, "4 to 5"], [6, 8, "6 to 7"], [8, 13, "8 to 12"], [13, 99, "Adults"]], rows = bands.map(([a, b, l]) => [l, c.filter(p => p.years >= a && p.years < b).length]), max = Math.max(1, ...rows.map(x => x[1]));
      morphInto(q(r, "#cres"), `<p class="big">${few(c.length)}</p><p class="muted">${c.length === 1 ? "person matches" : "people match"}</p>${c.length >= 5 ? `<div class="bars wide">${rows.filter(x => x[1]).map(([l, n]) => `<div><span>${l}</span><span>${n < 5 ? "" : `<i style="width:calc((100% - 90px)*${n / max})"></i>`}${few(n)}</span></div>`).join("")}</div>` : `<p>${+q(r, "#cmin").value > +q(r, "#cmax").value ? "The youngest age is above the oldest age, so nobody can match." : c.length ? "Too few to break down." : "Nobody matches. Try a wider age range."}</p>`}`);
      const p = D.people.find(x => x.id === q(r, "#csub").value), peers = D.people.filter(x => x.group === "child" && x !== p && Math.abs(x.years - p.years) <= 1);
      const out = Object.entries(SCORES).filter(([k]) => k !== "age" && p[k] != null).map(([k, label]) => { const v = peers.map(x => x[k]).filter(x => x != null); if (v.length < 8) return [label, p[k], null, v.length]; const m = mean(v), s = Math.sqrt(v.reduce((a, x) => a + (x - m) ** 2, 0) / (v.length - 1)); return [label, p[k], s ? (p[k] - m) / s : null, v.length]; });
      morphInto(q(r, "#cnorm"), `<div class="scroll"><table class="stack"><thead><tr><th>Score</th><th class="num">This person</th><th class="num">Number of peers</th><th class="num">z-score</th><th>Compared with peers</th></tr></thead><tbody>${out.map(([l, v, z, n]) => `<tr><td data-l="Score">${esc(cap(l))}</td><td class="num" data-l="This person">${num(v)}</td><td class="num" data-l="Number of peers">${n}</td><td class="num" data-l="z-score">${z == null ? "not enough" : num(z)}</td><td data-l="Compared with peers">${z == null ? "" : `<span class="zbar"><i style="left:${50 + Math.max(-3, Math.min(3, z)) / 3 * 50}%"></i></span>`}</td></tr>`).join("")}</tbody></table></div><p class="fine">The line marks the peer average, and the bar runs from 3 standard deviations below to 3 above. A z-score describes a difference. It is not a diagnosis.</p>`);
    },
    mount(r) { r.addEventListener("input", () => { this.draw(r); }); r.addEventListener("change", () => log("cohort.count", `${few(inCohort(r).length)} people match`)); },
  };
  P.models = {
    html: head("Model shop", "Can brain connectivity predict a score better than simply knowing someone's age? Each model is scored on people it never saw, then ranked by what it adds beyond age.") + `<div class="panel"><button class="go" id="mrun">Train all six models</button> <span id="mstat" class="muted" role="status"></span><div id="mtab"></div></div>`,
    rows: [],
    draw(r) { const x = this.rows.slice().sort((a, b) => (b.target === "age" ? -9 : b.beyond) - (a.target === "age" ? -9 : a.beyond)), f = v => num(v); morphInto(q(r, "#mtab"), x.length ? `<div class="scroll"><table class="stack"><thead><tr><th>Score</th><th class="num">People</th><th class="num">Age only (r)</th><th class="num">Brain only (r)</th><th class="num">Brain beyond age (r)</th></tr></thead><tbody>${x.map(m => `<tr><td data-l="Score">${esc(cap(SCORES[m.target]))}</td><td class="num" data-l="People">${m.n}</td><td class="num" data-l="Age only (r)">${m.target === "age" ? "n/a" : f(m.age)}</td><td class="num" data-l="Brain only (r)">${f(m.brain)}</td><td class="num" data-l="Brain beyond age (r)">${m.target === "age" ? "n/a" : f(m.beyond)}</td></tr>`).join("")}</tbody></table></div><p class="fine">Each r compares predicted with real scores. Near or below 0 means no useful prediction. The age row includes adults, so telling children from adults makes it look easy. Submit a prediction job on the <a href="#cluster">cluster</a> to test whether a result beats chance.</p>` : ""); },
    mount(r) { q(r, "#mrun").addEventListener("click", e => { const b = e.target, t = performance.now(), w = new Worker(new URL("./worker.js", import.meta.url), { type: "module" }), all = Object.keys(SCORES); b.disabled = true; this.rows = []; const stat = s => { q(r, "#mstat").textContent = s; }; stat("Training 1 of 6…"); w.onmessage = ({ data: m }) => { if (m.done) { w.terminate(); b.disabled = false; stat(`Finished in ${num((performance.now() - t) / 1000, 1)} s`); log("model_shop.leaderboard", "6 models, 5-fold cross-validation", performance.now() - t); } else { this.rows.push(m); stat(`Training ${Math.min(6, this.rows.length + 1)} of 6…`); } this.draw(r); }; w.onerror = () => { w.terminate(); b.disabled = false; stat("Training failed. Reload the page and try again."); log("model_shop.leaderboard", "worker failed", 0, false); }; w.postMessage({ kind: "shop", targets: all, data: { Z, people: D.people, folds: D.folds } }); }); },
  };
  const CELLS = ["// Cells run JavaScript on your device. Names assigned without const stay for later cells.\nkids = people.filter(p => p.group === \"child\")\nprint(kids.length, \"children, mean age\", stats.mean(kids.map(p => p.years)).toFixed(1))", "scatter(kids.map(p => p.years), kids.map(p => p.tom), \"Age in years\", \"Theory of mind\")\nprint(\"rank correlation:\", stats.spearman(kids.map(p => p.years), kids.map(p => p.tom)).toFixed(3))", "// connectivity(i) gives person i's 741 connections\nhist(people.map((p, i) => stats.mean(connectivity(i))), \"Average connectivity\")"];
  P.notebook = {
    html: head("Notebook", "A live kernel with the demo data loaded: <code>people</code>, <code>connectivity(i)</code>, <code>pairs</code>, <code>labels</code>, <code>stats</code>, <code>print</code>, <code>scatter</code> and <code>hist</code>.") + `<div class="acts" style="margin-top:18px"><button class="go" id="nball">Run all</button><button id="nbadd">Add a cell</button><button id="nbkill">Restart kernel</button><span id="nbstat" class="muted" role="status" style="align-self:center"></span></div><div id="cells"></div>`,
    w: null, wait: new Map(), n: 0,
    kernel() { if (this.w) return this.w; this.w = new Worker(new URL("./kernel.js", import.meta.url), { type: "module" }); this.w.onmessage = ({ data: m }) => { this.wait.get(m.id)?.(m); this.wait.delete(m.id); }; this.w.onerror = e => this.restart("The kernel stopped: " + (e.message || "unknown error")); this.w.postMessage({ data: { Z, D } }); return this.w; },
    restart(why) { this.w?.terminate(); this.w = null; for (const f of this.wait.values()) f({ out: [], error: why, ms: 0 }); this.wait.clear(); },
    async run(c) {
      const o = q(c, ".out"), id = ++this.n, code = q(c, "textarea").value; o.innerHTML = `<p class="muted">Running…</p>`;
      const m = await new Promise(f => { const late = setTimeout(() => this.restart("Stopped after 20 seconds. The kernel was restarted, so run earlier cells again."), 20000); this.wait.set(id, x => { clearTimeout(late); f(x); }); this.kernel().postMessage({ id, code }); });
      const w = Math.min(560, Math.max(260, o.clientWidth));
      o.innerHTML = m.out.map(x => x.text != null ? `<pre>${esc(x.text.slice(0, 5000))}</pre>` : plot(x, w)).join("") + (m.error ? `<p class="err">${esc(m.error)}</p>` : "") || `<p class="muted">Done, no output.</p>`;
      log("notebook.run_cell", m.error || "ok", m.ms, !m.error); return !m.error;
    },
    add(r, code = "") { const d = document.createElement("div"), k = r.querySelectorAll(".cell").length + 1; d.className = "panel cell"; d.innerHTML = `<label for="cell${k}">Cell ${k}</label><textarea id="cell${k}" spellcheck="false" rows="${Math.max(3, code.split("\n").length + 1)}"></textarea><div class="acts"><button class="small" data-cell="run">Run cell</button></div><div class="out"></div>`; q(d, "textarea").value = code; q(r, "#cells").append(d); return d; },
    mount(r) {
      CELLS.forEach(c => this.add(r, c)); const say = s => { q(r, "#nbstat").textContent = s; };
      r.addEventListener("click", e => { if (e.target.dataset.cell) this.run(e.target.closest(".cell")); });
      q(r, "#nbadd").addEventListener("click", () => q(this.add(r), "textarea").focus()); q(r, "#nbkill").addEventListener("click", () => { this.restart("The kernel was restarted."); say("Kernel restarted. Variables are cleared."); });
      q(r, "#nball").addEventListener("click", async () => { say("Running…"); for (const c of r.querySelectorAll(".cell")) if (!await this.run(c)) { say("Stopped at the first error."); return; } say("All cells ran."); });
    },
  };
  function plot(x, w) { const ok = v => v.length && v.every(Number.isFinite); if (x.plot === "hist") return ok(x.values) ? histogram({ w, values: x.values, marks: [], xlab: x.xlab, ylab: "Count", label: "Histogram" }) : `<p class="err">hist needs a list of numbers.</p>`; return ok(x.x) && ok(x.y) && x.x.length === x.y.length ? scatter({ w, pts: x.x.map((v, i) => ({ x: v, y: x.y[i], tip: `${num(v)}, ${num(x.y[i])}` })), xlab: x.xlab, ylab: x.ylab, label: "Scatter plot" }) : `<p class="err">scatter needs two lists of numbers of the same length.</p>`; }
  P.planner = {
    html: head("Calendar and tickets", "Add events in plain English and file ideas. Both stay in this browser.") + `<div class="two"><div class="panel"><h2>Calendar</h2><form id="eform"><label for="ev">New event</label><div class="row"><input id="ev" class="grow" placeholder="design review next Friday at 2pm" maxlength="120"><button class="go">Add</button></div></form><p id="everr" class="err" role="alert"></p><ul id="evs" class="list"></ul></div><div class="panel"><h2>Tickets</h2><form id="tform"><label for="tk">New idea</label><div class="row"><input id="tk" class="grow" placeholder="make the sidebar collapsible" maxlength="160"><button class="go">File</button></div></form><ul id="tks" class="list"></ul></div></div>`,
    addEvent(text) { const x = parseWhen(text); if (!x) return null; set("events", [...get("events", []), { id: Date.now(), title: x.title, at: x.date.getTime(), timed: x.timed }].sort((a, b) => a.at - b.at)); log("calendar.add", x.title); return x; },
    addTicket(text) { const t = get("tickets", []), n = Math.max(0, ...t.map(x => x.n)) + 1; set("tickets", [...t, { n, text, done: false }]); log("ticket.file", `#${n} ${text}`); return n; },
    fmt: x => new Date(x.at).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", ...(x.timed ? { hour: "numeric", minute: "2-digit" } : {}) }),
    draw(r) { morphInto(q(r, "#evs"), get("events", []).map(x => `<li><span><b>${esc(x.title)}</b><br><span class="muted">${esc(this.fmt(x))}</span></span><button class="small" data-evdel="${x.id}">Remove</button></li>`).join("") || `<li class="muted">No events yet.</li>`); morphInto(q(r, "#tks"), get("tickets", []).map(x => `<li><span>${x.done ? "✓ " : ""}#${x.n} ${esc(x.text)}</span><button class="small" data-tk="${x.n}">${x.done ? "Reopen" : "Close"}</button></li>`).join("") || `<li class="muted">No tickets yet.</li>`); },
    mount(r) {
      q(r, "#eform").addEventListener("submit", e => { e.preventDefault(); const t = q(r, "#ev").value.trim(); if (!t) return; const ok = this.addEvent(t); q(r, "#everr").textContent = ok ? "" : "I couldn't find a date in that. Try “tomorrow”, “next Friday at 2pm” or “Jan 8”."; if (ok) q(r, "#ev").value = ""; this.draw(r); });
      q(r, "#tform").addEventListener("submit", e => { e.preventDefault(); const t = q(r, "#tk").value.trim(); if (!t) return; this.addTicket(t); q(r, "#tk").value = ""; this.draw(r); });
      r.addEventListener("click", e => { const d = e.target.dataset; if (d.evdel) set("events", get("events", []).filter(x => x.id !== +d.evdel)); if (d.tk) set("tickets", get("tickets", []).map(x => x.n === +d.tk ? { ...x, done: !x.done } : x)); if (d.evdel || d.tk) this.draw(r); });
    },
  };
  P.memory = {
    html: head("Memory", "What the demo remembers, and how it knows. Correcting a fact retires the old one, so the history stays visible.") + `<form id="fform" class="panel row"><div class="grow"><label for="fact">Tell it something to remember</label><input id="fact" maxlength="200" placeholder="I prefer short answers"></div><button class="go">Remember</button></form><div class="panel"><div id="flist"></div></div><button id="wipe">Erase everything saved in this browser</button>`,
    draw(r) { const f = facts(); morphInto(q(r, "#flist"), f.length ? `<ul class="list">${f.map(x => x.id === this.fixing ? `<li><form id="fixform" class="row" style="flex:1"><div class="grow"><label for="fix">What is correct?</label><input id="fix" maxlength="200"></div><button class="go">Save</button><button type="button" data-nofix>Cancel</button></form></li>` : `<li${x.retired ? ' class="old"' : ""}><span>${x.retired ? `<s>${esc(x.text)}</s>` : esc(x.text)}<br><span class="muted">${esc(x.how)}${x.retired ? ", retired" : ""}</span></span>${x.retired ? "" : `<button class="small" data-fix="${esc(x.id)}">Correct</button>`}</li>`).join("")}</ul>` : `<p class="muted">Nothing remembered yet.</p>`); },
    mount(r) {
      q(r, "#fform").addEventListener("submit", e => { e.preventDefault(); const t = q(r, "#fact").value.trim(); if (!t) return; remember(t, "You said it"); log("memory.save", t); q(r, "#fact").value = ""; this.draw(r); });
      r.addEventListener("click", e => { const d = e.target.dataset; if (d.fix) { this.fixing = d.fix; this.draw(r); const i = q(r, "#fix"); i.value = facts().find(x => x.id === d.fix).text; i.focus(); } if ("nofix" in d) { this.fixing = null; this.draw(r); } });
      r.addEventListener("submit", e => { if (e.target.id !== "fixform") return; e.preventDefault(); const id = this.fixing, t = q(r, "#fix").value.trim(); this.fixing = null; if (t && t !== facts().find(x => x.id === id).text) { retire(id); remember(t, "You corrected it"); log("memory.correct", t); } this.draw(r); });
      q(r, "#wipe").addEventListener("click", () => { if (confirm("Erase all notes, highlights, memory, events and tickets saved by this demo?")) { clearAll(); location.reload(); } });
    },
  };
  P.activity = {
    html: head("Activity", "Every tool call this page has made, with its time and outcome. The demo makes no AI model calls, so it costs nothing to run.") + `<div id="astat" class="stats"></div><div class="panel"><h2>Flow</h2><div id="aflow"></div></div><div class="panel"><label class="check"><input type="checkbox" id="aerr"> Show errors only</label><div id="alist"></div></div>`,
    draw(r) {
      const bad = events.filter(e => !e.ok), by = {}; events.forEach(e => { const k = e.tool.split(".")[0]; (by[k] ??= { n: 0, ms: 0 }).n++; by[k].ms += e.ms; });
      morphInto(q(r, "#astat"), [["Tool calls", int(events.length)], ["Errors", int(bad.length)], ["AI model calls", "0"]].map(([l, v]) => `<div><span class="muted">${l}</span><b>${v}</b></div>`).join(""));
      const k = Object.entries(by).sort((a, b) => b[1].n - a[1].n), max = Math.max(1, ...k.map(x => x[1].n));
      morphInto(q(r, "#aflow"), k.length ? `<div class="bars wide">${k.map(([n, x]) => `<div><span>${esc(n)}</span><span><i style="width:calc((100% - 90px)*${x.n / max})" data-tip="${esc(`${x.n} calls\n${num(x.ms / 1000)} s in total`)}"></i>${x.n}</span></div>`).join("")}</div>` : `<p class="muted">No calls yet.</p>`);
      const l = (q(r, "#aerr").checked ? bad : events).slice(-60).reverse();
      morphInto(q(r, "#alist"), l.length ? `<div class="scroll"><table class="stack"><thead><tr><th>Time</th><th>Tool</th><th>Detail</th><th>Result</th><th class="num">Took</th></tr></thead><tbody>${l.map(e => `<tr><td data-l="Time">${e.at.toLocaleTimeString()}</td><td data-l="Tool"><code>${esc(e.tool)}</code></td><td data-l="Detail">${esc(e.detail.slice(0, 140))}</td><td data-l="Result"><span class="state ${e.ok ? "COMPLETED" : "FAILED"}">${e.ok ? "OK" : "Failed"}</span></td><td class="num" data-l="Took">${e.ms >= 1 ? num(e.ms / 1000) + " s" : "instant"}</td></tr>`).join("")}</tbody></table></div>` : `<p class="muted">${q(r, "#aerr").checked ? "No errors." : "No calls yet."}</p>`);
    },
    mount(r) { q(r, "#aerr").addEventListener("change", () => this.draw(r)); },
  };
  const FILES = ["app", "panels", "stats", "sched", "worker", "kernel", "charts", "papers", "graph", "library", "brain3d", "store", "when"];
  P.code = {
    html: head("Code graph and GitHub", "This demo's own source, read live: each dot is a file and each line is an import. Select a file to see what it provides.") + `<div class="panel"><h2>Code graph</h2><div id="cgraph"><p class="muted">Reading the source…</p></div><div id="cinfo"></div></div><div class="panel"><h2>GitHub</h2><form id="gform" class="row"><div class="grow"><label for="gq">Public repository (owner/name)</label><input id="gq" value="niivue/niivue" maxlength="100"></div><button class="go">Look up</button></form><div id="gres" role="status"></div></div>`,
    mods: null, sel: "stats",
    async show(r) {
      if (!this.mods) { const t = performance.now(); try { this.mods = await Promise.all(FILES.map(async f => { const s = await fetch(new URL(`./${f}.js`, import.meta.url)).then(x => { if (!x.ok) throw new Error("HTTP " + x.status); return x.text(); }); return { id: f, lines: s.split("\n").length, uses: [...new Set([...s.matchAll(/(?:from |import )"\.\/(\w+)\.js"|new URL\("\.\/(\w+)\.js"/g)].map(m => m[1] || m[2]))], gives: [...s.matchAll(/^export (?:async )?(?:function|const|class) (\w+)/gm)].map(m => m[1]) }; })); log("codegraph.build", `${FILES.length} files`, performance.now() - t); } catch (e) { q(r, "#cgraph").innerHTML = `<p class="err">The source could not be read: ${err(e)}</p>`; return; } }
      this.draw(r);
    },
    draw(r) { if (!this.mods) return; const m = this.mods, s = m.find(x => x.id === this.sel); morphInto(q(r, "#cgraph"), graphSVG(m.map(x => ({ id: x.id, label: x.id + ".js", r: 6 + Math.sqrt(x.lines) * .5, color: x === s ? "var(--green)" : "var(--pink)" })), m.flatMap(x => x.uses.map(u => [x.id, u])), Math.max(280, q(r, "#cgraph").clientWidth), "data-mod")); morphInto(q(r, "#cinfo"), `<p><b>${s.id}.js</b>, ${int(s.lines)} lines. ${s.uses.length ? `Uses ${s.uses.map(u => u + ".js").join(", ")}.` : "Uses no other file."} ${s.gives.length ? `Provides <code>${s.gives.map(esc).join("</code>, <code>")}</code>.` : ""}</p>`); },
    mount(r) {
      r.addEventListener("click", e => { const m = e.target.closest("[data-mod]"); if (m) { this.sel = m.dataset.mod; this.draw(r); } });
      q(r, "#gform").addEventListener("submit", async e => {
        e.preventDefault(); const n = q(r, "#gq").value.trim(), o = q(r, "#gres"); if (!/^[\w.-]+\/[\w.-]+$/.test(n)) { o.innerHTML = `<p class="err">Write it as owner/name, for example niivue/niivue.</p>`; return; }
        o.innerHTML = `<p class="muted">Looking it up…</p>`; const t = performance.now(), api = p => fetch("https://api.github.com/repos/" + n + p, { signal: AbortSignal.timeout(20000), referrerPolicy: "no-referrer" }).then(x => { if (!x.ok) throw new Error(x.status === 404 ? "no public repository has that name" : x.status === 403 || x.status === 429 ? "GitHub's hourly limit for visitors was reached; try later" : "HTTP " + x.status); return x.json(); });
        try { const [a, c] = await Promise.all([api(""), api("/commits?per_page=5")]); o.innerHTML = `<p style="margin-top:14px"><b><a href="${esc(a.html_url)}" target="_blank" rel="noopener">${esc(a.full_name)}</a></b><br>${esc(a.description || "No description.")}</p><p class="muted">${int(a.stargazers_count)} stars, ${int(a.open_issues_count)} open issues and pull requests${a.language ? ", mostly " + esc(a.language) : ""}</p><h3>Latest commits</h3><ul class="list">${c.map(x => `<li><span>${esc(x.commit.message.split("\n")[0].slice(0, 120))}<br><span class="muted">${esc(new Date(x.commit.author.date).toLocaleDateString())}</span></span></li>`).join("")}</ul>`; log("github.repo", n, performance.now() - t); } catch (x) { o.innerHTML = `<p class="err">Lookup failed: ${err(x)}.</p>`; log("github.repo", n + ": " + err(x), performance.now() - t, false); }
      });
    },
  };
  P.abilities = {
    html: head("What Neurelle can do", "What each ability does, and how much of it runs in this public demo.") + `<div class="panel"><label for="aq">Search abilities</label><input id="aq" placeholder="brain, notes, cluster"><div id="atab"></div></div>`,
    draw(r) { const s = q(r, "#aq").value.toLowerCase(), l = ABILITIES.filter(a => a.join(" ").toLowerCase().includes(s)); morphInto(q(r, "#atab"), [...new Set(l.map(a => a[0]))].map(g => `<h2 class="gh">${g}</h2><ul class="list abil">${l.filter(a => a[0] === g).map(([, n, t, to, d]) => `<li><span><b>${to ? `<a href="#${to}">${n}</a>` : n}</b><br><span class="muted">${d}</span></span><span class="tag ${t}">${TAG[t]}</span></li>`).join("")}</ul>`).join("") || `<p class="muted">Nothing matches.</p>`); },
    mount(r) { q(r, "#aq").addEventListener("input", () => this.draw(r)); },
  };

  // 3D views, added to the Brain page
  const three = { view: null, net: null, want: "",
    group(g) { this.want = g; if (!this.view) return; document.querySelectorAll("#atlasgroup button").forEach(b => b.setAttribute("aria-pressed", b.dataset.g === g)); this.view.show(g); },
    async show() {
      const c = document.getElementById("atlas3d"), info = document.getElementById("atlasinfo");
      if (!this.net) {
        const avg = g => { const s = new Float64Array(EDGES); let n = 0; D.people.forEach((p, i) => { if (p.group !== g) return; n++; for (let e = 0; e < EDGES; e++) s[e] += Z[i * EDGES + e]; }); return s.map(x => x / n); }, C = avg("child"), A = avg("adult"), pickE = () => { const k = document.getElementById("netkind").value, v = k === "child" ? C : k === "adult" ? A : A.map((x, i) => x - C[i]); return Array.from(v, (x, e) => ({ v: x, i: PAIRS[e][0], j: PAIRS[e][1] })).sort((a, b) => Math.abs(b.v) - Math.abs(a.v)).slice(0, +document.getElementById("netn").value); };
        this.net = connectomeView(document.getElementById("net3d"), D.coords, D.labels, pickE); for (const id of ["netkind", "netn"]) document.getElementById(id).addEventListener("input", () => { document.getElementById("nettext").textContent = document.getElementById("netkind").value === "diff" ? "Blue: stronger in adults. Pink: stronger in children." : "Blue: the two regions rise and fall together. Pink: they move in opposite directions."; this.net.draw(); });
      }
      this.net.draw();
      if (this.view) return this.view.draw(); if (this.loading) return; this.loading = true;
      try {
        const [m, b] = await Promise.all(["atlas40.json", "atlas40.bin"].map(async (f, i) => { const x = await fetch(new URL("../data/" + f, import.meta.url)); if (!x.ok) throw new Error("HTTP " + x.status); return i ? x.arrayBuffer() : x.json(); }));
        const s = document.getElementById("atlasgroup"); s.innerHTML = ["", ...Object.keys(GROUP_COLORS)].map(g => `<button data-g="${esc(g)}" aria-pressed="${!g}"><i style="background:${GROUP_COLORS[g] || "linear-gradient(90deg,#f472b6,#34d399)"}"></i>${esc(g || "Whole brain")}<span>${m.regions.filter(r => !g || r.group === g).length}</span></button>`).join("");
        this.view = atlasView(c, m, b, x => { info.innerHTML = x ? `<b>${esc(x.name)}</b>, ${num(x.mm3 / 1000)} cm³ at 40 weeks` : "Drag to turn. Click a region to name it."; if (x) log("atlas.region", x.name); });
        if (!this.view) { info.textContent = "This browser has no WebGL 2, so the 3D atlas cannot be drawn."; return; }
        s.addEventListener("click", e => { const b = e.target.closest("button"); if (b) this.group(b.dataset.g); }); if (this.want) this.group(this.want); info.textContent = "Drag to turn. Click a region to name it."; this.view.draw();
      } catch (e) { info.textContent = "The 3D atlas did not load: " + (e.message || e); this.loading = false; }
    } };

  P.embeddings = embeddingsPanel({ head, morphInto, papers: () => EX?.papers });
  fetch("data/examples.json").then(x => { if (!x.ok) throw new Error("HTTP " + x.status); return x.json(); }).then(x => { EX = x; Object.assign(SEED, paperNotes(x.papers)); log("library.load", `${x.papers.length} papers, ${x.runs.length} research runs`); const pg = location.hash.slice(1); if (["papers", "research", "notes", "embeddings"].includes(pg)) P[pg].draw(document.getElementById(pg)); }).catch(e => { log("library.load", e.message, 0, false); for (const i of ["pex", "rex"]) { const el = document.getElementById(i); if (el) morphInto(el, `<p class="err">The examples did not load. Reload the page to try again.</p>`); } });
  document.addEventListener("click", e => {
    const xr = e.target.closest("[data-xrun]"); if (xr) { openRun = EX.runs[+xr.dataset.xrun]; P.research.draw(document.getElementById("research")); document.getElementById("rsaved").scrollIntoView({ block: "start" }); log("research.open", openRun.title); return; }
    const t = e.target.closest("[data-read],[data-keep],[data-note],[data-listen],[data-sen],[data-rsave],[data-rdown]"); if (!t) return; const d = t.dataset;
    if (d.note != null) { if (t.tagName === "A") e.preventDefault(); if (!(d.note in notes())) { saveNote(d.note, `# ${d.note}\n\n`); } openNote = d.note; editing = false; if (location.hash !== "#notes") location.hash = "notes"; else P.notes.draw(document.getElementById("notes")); }
    if (d.keep) { const p = pick(d.keep), l = library(); if (p) set("library", l.some(x => x.id === p.id) ? l.filter(x => x.id !== p.id) : [...l, p]); const pg = location.hash.slice(1); P[pg]?.draw(document.getElementById(pg)); }
    if (d.read) { reading = pick(d.read); voice.stop(); const host = document.getElementById(location.hash === "#research" ? "rreader" : "preader"); if (reading && host) { document.querySelectorAll("#reader").forEach(x => x.remove()); host._html = null; host.innerHTML = readerHTML(reading); host.scrollIntoView({ block: "start" }); log("papers.open", reading.title); } }
    if (d.sen != null && reading) { const m = { ...get("marks", {}) }, s = new Set(m[reading.id] || []), i = +d.sen; s.has(i) ? s.delete(i) : s.add(i); m[reading.id] = [...s]; set("marks", m); t.classList.toggle("hl", s.has(i)); t.setAttribute("aria-pressed", s.has(i)); }
    if (d.listen && reading) { if (d.listen === "play") document.getElementById("voicemsg").textContent = voice.start(sentences(reading.abstract), i => document.querySelectorAll(".sen").forEach((x, k) => x.classList.toggle("now", k === i))); if (d.listen === "stop") voice.stop(); if (d.listen === "next") voice.skip(1); if (d.listen === "back") voice.skip(-1); }
    if (d.rsave) { const name = "Research: " + run.topic.slice(0, 60); saveNote(name, P.research.markdown()); openNote = name; go("notes"); }
    if (d.rdown) download("research.md", P.research.markdown());
  });
  document.addEventListener("keydown", e => { if ((e.key === "Enter" || e.key === " ") && e.target.matches?.("[data-sen],.gn")) { e.preventDefault(); e.target.dispatchEvent(new MouseEvent("click", { bubbles: true })); } });
  return { P, three, openNote: n => { openNote = n; editing = false; } };
}
