// Force-directed layout for the knowledge graph and the code graph.
export function layout(nodes, edges, w, h, steps = 320) {
  const p = nodes.map((_, i) => { const a = i * 2.399963, r = 30 + 22 * Math.sqrt(i); return { x: w / 2 + r * Math.cos(a), y: h / 2 + r * Math.sin(a) }; });
  const k = Math.sqrt(w * h / Math.max(1, nodes.length)) * .62, at = new Map(nodes.map((n, i) => [n.id, i]));
  const E = edges.map(([a, b]) => [at.get(a), at.get(b)]).filter(([a, b]) => a != null && b != null && a !== b);
  for (let s = 0; s < steps; s++) {
    const f = p.map(q => ({ x: (w / 2 - q.x) * .02, y: (h / 2 - q.y) * .03 })), heat = 12 * (1 - s / steps) + .3;
    for (let i = 0; i < p.length; i++) for (let j = i + 1; j < p.length; j++) { const dx = p[i].x - p[j].x || .1, dy = p[i].y - p[j].y || .1, d2 = dx * dx + dy * dy, q = k * k / d2; f[i].x += dx * q; f[i].y += dy * q; f[j].x -= dx * q; f[j].y -= dy * q; }
    for (const [a, b] of E) { const dx = p[a].x - p[b].x, dy = p[a].y - p[b].y, d = Math.hypot(dx, dy) / k; f[a].x -= dx * d * .5; f[a].y -= dy * d * .5; f[b].x += dx * d * .5; f[b].y += dy * d * .5; }
    p.forEach((q, i) => { const l = Math.hypot(f[i].x, f[i].y) || 1, m = Math.min(l, heat); q.x = Math.max(60, Math.min(w - 60, q.x + f[i].x / l * m)); q.y = Math.max(18, Math.min(h - 26, q.y + f[i].y / l * m)); });
  }
  return { p, E };
}
