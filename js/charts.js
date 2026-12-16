// Small SVG charts as strings. Marks carry data-tip; app.js shows one shared tooltip.
export const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const num = (x, d = 2) => (Object.is(+x.toFixed(d), -0) ? 0 : +x).toFixed(d).replace("-", "−");
export const int = x => Math.round(x).toLocaleString("en-US");
function ticks(lo, hi, n = 5) {
  const raw = (hi - lo) / n, p = 10 ** Math.floor(Math.log10(raw)), s = [1, 2, 2.5, 5, 10].map(m => m * p).find(v => v >= raw), o = [];
  for (let v = Math.ceil(lo / s - 1e-9) * s; v <= hi + s * 1e-6; v += s) o.push(+v.toFixed(10));
  return o;
}
const fmt = v => Math.abs(v) >= 1000 ? int(v) : String(+v.toFixed(3)).replace("-", "−");
function frame({ w, h, x, y, xlab, ylab, body, label, L = 52, xt }) {
  const R = 14, T = 24, B = 44, X = v => L + (v - x[0]) / (x[1] - x[0]) * (w - L - R), Y = v => h - B - (v - y[0]) / (y[1] - y[0]) * (h - T - B);
  const gy = ticks(...y, 4).map(v => `<line x1="${L}" x2="${w - R}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--grid)"/><text x="${L - 8}" y="${Y(v) + 4}" text-anchor="end">${fmt(v)}</text>`).join("");
  const gx = (xt || ticks(...x, w < 380 ? 4 : 6)).map(v => `<text x="${X(v)}" y="${h - B + 18}" text-anchor="middle">${fmt(v)}</text>`).join("");
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(label)}">${gy}${gx}<text x="${L}" y="13">${esc(ylab)}</text><text x="${(L + w - R) / 2}" y="${h - 4}" text-anchor="middle">${esc(xlab)}</text>${body(X, Y)}</svg>`;
}
const pad = (a, f = .06) => { const lo = Math.min(...a), hi = Math.max(...a), d = (hi - lo || 1) * f; return [lo - d, hi + d]; };

export function scatter({ w, pts, xlab, ylab, label, line, diagonal }) {
  const x = pad(pts.map(p => p.x)), y = pad(pts.map(p => p.y));
  return frame({ w, h: 290, x, y, xlab, ylab, label, body: (X, Y) => {
    const seg = (a, b) => `<line x1="${X(a[0])}" y1="${Y(a[1])}" x2="${X(b[0])}" y2="${Y(b[1])}" stroke="var(--muted)" stroke-width="1.5" stroke-dasharray="6 4"/>`;
    const lo = Math.max(x[0], y[0]), hi = Math.min(x[1], y[1]);
    return (diagonal ? seg([lo, lo], [hi, hi]) : "") + (line ? seg([x[0], line(x[0])], [x[1], line(x[1])]) : "") +
      pts.map(p => `<circle cx="${X(p.x).toFixed(1)}" cy="${Y(p.y).toFixed(1)}" r="4" fill="var(--pink)" stroke="var(--alt)" stroke-width="1.5" data-tip="${esc(p.tip)}"/>`).join("");
  } });
}
export function histogram({ w, values, marks, xlab, label, ylab = "Shuffles" }) {
  let lo = Infinity, hi = -Infinity; for (const v of values) { if (v < lo) lo = v; if (v > hi) hi = v; }
  for (const m of marks) { lo = Math.min(lo, m.v); hi = Math.max(hi, m.v); }
  const d = (hi - lo || 1) * .04; lo -= d; hi += d;
  const bins = 36, c = new Array(bins).fill(0), step = (hi - lo) / bins;
  for (const v of values) c[Math.min(bins - 1, Math.floor((v - lo) / step))]++;
  return frame({ w, h: 290, x: [lo, hi], y: [0, Math.max(...c) * 1.32], xlab, ylab, label, L: 60, body: (X, Y) =>
    c.map((n, i) => { if (!n) return ""; const a = X(lo + i * step) + 1, bw = X(lo + (i + 1) * step) - X(lo + i * step) - 2, top = Y(n), r = Math.min(3, Y(0) - top);
      return `<path d="M${a} ${Y(0)}V${top + r}q0 ${-r} ${r} ${-r}h${bw - 2 * r}q${r} 0 ${r} ${r}V${Y(0)}Z" fill="var(--blue)" data-tip="${esc(`${num(lo + i * step)} to ${num(lo + (i + 1) * step)}\n${ylab}: ${int(n)}`)}"/>`; }).join("") +
    marks.map((m, i) => { const px = X(m.v), right = px > w * .55; return `<line x1="${px}" x2="${px}" y1="${30 + i * 18}" y2="${Y(0)}" stroke="var(--text)" stroke-width="1.5" stroke-dasharray="6 4"/><text class="k" x="${px + (right ? -6 : 6)}" y="${40 + i * 18}" text-anchor="${right ? "end" : "start"}">${esc(m.name)}: ${num(m.v)}</text>`; }).join("") });
}
export function growthLine({ w, xs, ys, xlab, ylab, label, tip }) {
  const hi = Math.max(...ys) * 1.14;
  return frame({ w, h: 290, x: [xs[0] - .3, xs.at(-1) + .3], y: [0, hi], xlab, ylab, label, xt: xs.filter((_, i) => i % 2 === 0), body: (X, Y) =>
    `<polyline fill="none" stroke="var(--pink)" stroke-width="2" stroke-linejoin="round" points="${xs.map((x, i) => X(x) + "," + Y(ys[i])).join(" ")}"/>` +
    xs.map((x, i) => `<circle cx="${X(x)}" cy="${Y(ys[i])}" r="4.5" fill="var(--pink)" stroke="var(--alt)" stroke-width="2"/><circle cx="${X(x)}" cy="${Y(ys[i])}" r="16" fill="transparent" data-tip="${esc(tip(x, ys[i]))}"/>`).join("") +
    [0, xs.length - 1].map(i => `<text class="k" x="${X(xs[i])}" y="${Y(ys[i]) - 12}" text-anchor="${i ? "end" : "start"}">${num(ys[i])}</text>`).join("") });
}
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
export function heatmap({ w, M, labels, networks, lim, names }) {    // M: 39x39, adults minus children
  const n = labels.length, o = labels.map((_, i) => i).sort((a, b) => networks[a] < networks[b] ? -1 : networks[a] > networks[b] ? 1 : a - b);
  const L = 70, s = (w - L - 4) / n; let out = "", from = 0;
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    const i = o[r], j = o[c], v = i === j ? 0 : M[i][j], t = Math.min(1, Math.abs(v) / lim), col = mix([58, 47, 66], v > 0 ? [59, 130, 246] : [236, 72, 153], t);
    out += `<rect x="${(L + c * s).toFixed(2)}" y="${(r * s).toFixed(2)}" width="${(s + .3).toFixed(2)}" height="${(s + .3).toFixed(2)}" fill="rgb(${col})"${i === j ? "" : ` data-tip="${esc(`${labels[i]} ↔ ${labels[j]}\n${v > 0 ? names[1] : names[0]} by ${num(Math.abs(v))}`)}"`}/>`;
  }
  let lastY = -99;
  for (let r = 1; r <= n; r++) if (r === n || networks[o[r]] !== networks[o[from]]) {
    const y = (from + r) / 2 * s + 4;
    if (y - lastY > 12) { out += `<text x="${L - 6}" y="${y}" text-anchor="end" style="font-size:11px">${esc(networks[o[from]])}</text>`; lastY = y; }
    if (r < n) out += `<path d="M${L} ${r * s}H${w - 4}M${L + r * s} 0V${n * s}" stroke="var(--alt)" stroke-width="1"/>`;
    from = r;
  }
  return `<svg width="${w}" height="${n * s}" viewBox="0 0 ${w} ${n * s}" role="img" aria-label="Difference in connectivity between adults and children for every pair of 39 regions, grouped by network">${out}</svg>`;
}
