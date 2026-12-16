// Live literature search. Both services are free, need no key and allow browser calls.
const plain = s => new DOMParser().parseFromString(String(s || "").replace(/<\/?(h4|p|jats:p|jats:title|jats:sec)[^>]*>/gi, " "), "text/html").body.textContent.replace(/\s+/g, " ").trim();
async function json(url) { const r = await fetch(url, { signal: AbortSignal.timeout(25000), credentials: "omit", referrerPolicy: "no-referrer" }); if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); }
// PubMed allows three requests a second without a key, so calls wait their turn.
let turn = Promise.resolve();
const slot = () => { const mine = turn; turn = turn.then(() => new Promise(r => setTimeout(r, 380))); return mine; };
const EUTILS = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/";
async function ncbi(path, params) { for (let tries = 0; ; tries++) { await slot(); const r = await fetch(EUTILS + path + "?" + new URLSearchParams({ db: "pubmed", ...params }), { signal: AbortSignal.timeout(25000), credentials: "omit", referrerPolicy: "no-referrer" }); if (r.status === 429 && tries < 3) { await new Promise(f => setTimeout(f, 900 * (tries + 1))); continue; } if (!r.ok) throw new Error("HTTP " + r.status); return r; } }
export async function pubmedIds(term, n) { const d = await (await ncbi("esearch.fcgi", { term, retmax: n, retmode: "json", sort: "relevance" })).json(); return d.esearchresult?.idlist || []; }
export async function pubmedRecords(ids) {
  if (!ids.length) return [];
  const [xml, cited] = await Promise.all([ncbi("efetch.fcgi", { id: ids.join(","), retmode: "xml" }).then(r => r.text()), json("https://icite.od.nih.gov/api/pubs?" + new URLSearchParams({ pmids: ids.join(","), fl: "pmid,citation_count" })).catch(() => null)]);   // papers still show if the citation service is down
  const n = new Map((cited?.data || []).map(x => [String(x.pmid), x.citation_count])), doc = new DOMParser().parseFromString(xml, "text/xml"), tidy = e => (e?.textContent || "").replace(/\s+/g, " ").trim();
  return [...doc.querySelectorAll("PubmedArticle")].map(a => {
    const id = tidy(a.querySelector("MedlineCitation > PMID")), doi = tidy(a.querySelector('PubmedData > ArticleIdList > ArticleId[IdType="doi"]')), abs = [...a.querySelectorAll("Article > Abstract > AbstractText")].map(tidy).join(" ");
    return { id: (doi || "pmid" + id).toLowerCase(), pmid: id, title: tidy(a.querySelector("Article > ArticleTitle")).replace(/\.$/, ""), authors: [...a.querySelectorAll("Article > AuthorList > Author")].map(x => [tidy(x.querySelector("LastName")), tidy(x.querySelector("Initials"))].filter(Boolean).join(" ") || tidy(x.querySelector("CollectiveName"))).join(", "), year: tidy(a.querySelector("Article > Journal PubDate > Year")) || tidy(a.querySelector("Article > Journal MedlineDate")).slice(0, 4), cites: n.get(id) ?? null, abstract: abs, url: "https://pubmed.ncbi.nlm.nih.gov/" + id + "/", from: "PubMed" };
  });
}
export const pubmed = async (q, n = 12) => pubmedRecords(await pubmedIds(q, n));
export async function crossref(q, n = 10) {
  const d = await json("https://api.crossref.org/works?" + new URLSearchParams({ query: q, rows: n, filter: "type:journal-article", select: "DOI,title,author,issued,is-referenced-by-count,abstract" }));
  return (d.message?.items || []).filter(r => r.title?.[0]).map(r => ({ id: r.DOI.toLowerCase(), title: plain(r.title[0]), authors: (r.author || []).map(a => [a.family, a.given?.[0]].filter(Boolean).join(" ")).join(", "), year: r.issued?.["date-parts"]?.[0]?.[0] || "", cites: r["is-referenced-by-count"] ?? null, abstract: plain(r.abstract), url: "https://doi.org/" + encodeURI(r.DOI), from: "Crossref" }));
}
export const sentences = t => (t.match(/[^.!?]+(?:[.!?]+(?=\s+[A-Z(]|$)|$|[.!?])/g) || []).reduce((o, s) => { const l = o.length - 1; if (l >= 0 && !/[.!?]\s*$/.test(o[l])) o[l] += s; else if (l >= 0 && (o[l].length < 25 || /\b(e\.g|i\.e|vs|al|Fig|approx|cf)\.\s*$/.test(o[l]) || /\d\.$/.test(o[l]) && /^\d/.test(s))) o[l] += s; else o.push(s); return o; }, []).map(s => s.trim()).filter(Boolean);
const STOP = new Set("the a an of and or in on for to with how does do is are what between from by at as change changes which".split(" "));
export const terms = q => [...new Set(q.toLowerCase().match(/[a-z0-9-]{3,}/g) || [])].filter(w => !STOP.has(w));
const stem = w => w.replace(/(ies|es|s|ing|ed)$/, "");
export function score(paper, ts) { const T = paper.title.toLowerCase(), A = paper.abstract.toLowerCase(); let s = 0; for (const t of ts) s += (T.includes(stem(t)) ? 3 : 0) + (A.includes(stem(t)) ? 1 : 0); return s / (4 * ts.length || 1) + Math.log10(1 + (paper.cites || 0)) * .06; }
export function finding(paper, ts) {               // the sentence that best states a result, word for word
  let best = "", top = 1;
  for (const s of sentences(paper.abstract)) { if (s.length < 50 || s.length > 420) continue; const l = s.toLowerCase(); let v = ts.filter(t => l.includes(stem(t))).length; if (/\b(we (found|show|observed|report|identified)|results|suggest|reveal|demonstrat|conclu|significant|associated|increas|decreas)/.test(l)) v += 2; if (v > top) { top = v; best = s; } }
  return best;
}
export const PLAN = [["What do reviews say?", q => `(${q}) AND review[pt]`], ["What did studies find?", q => `(${q}) AND ("we found"[tiab] OR "results show"[tiab] OR "showed that"[tiab]) NOT review[pt]`], ["How is it measured?", q => `(${q}) AND (method[tiab] OR methods[tiab] OR reliability[tiab])`], ["What are the limits and doubts?", q => `(${q}) AND (limitations[tiab] OR replication[tiab] OR confounds[tiab] OR inconsistent[tiab])`]];
