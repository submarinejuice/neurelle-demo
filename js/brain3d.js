// Two small 3D views: the newborn atlas (WebGL2) and a connectome (canvas).
// Both turn slowly until someone touches them, presses Pause, or asks for less motion.
let spinning = !matchMedia("(prefers-reduced-motion:reduce)").matches;
const spinners = new Set(), buttons = [...document.querySelectorAll(".spin")];
function setSpin(on) { spinning = on; for (const b of buttons) { b.textContent = on ? "❚❚ Pause" : "▶ Play"; b.setAttribute("aria-pressed", on); } if (on) requestAnimationFrame(turn); }
let last = 0;
function turn(t) { if (!spinning) return; const dt = Math.min(50, t - last); last = t; for (const s of spinners) if (s.el.clientWidth) { s.v.yaw += dt * .00022; s.redraw(); } requestAnimationFrame(turn); }
for (const b of buttons) b.addEventListener("click", () => setSpin(!spinning)); setSpin(spinning);
function drag(el, v, redraw) {
  let p = null; el.style.touchAction = "pan-y"; spinners.add({ el, v, redraw });
  el.addEventListener("pointerdown", e => { p = [e.clientX, e.clientY]; v.moved = 0; setSpin(false); el.setPointerCapture(e.pointerId); });
  el.addEventListener("pointermove", e => { if (!p) return; const dx = e.clientX - p[0], dy = e.clientY - p[1]; v.moved += Math.abs(dx) + Math.abs(dy); v.yaw += dx * .01; v.pitch = Math.max(-1.5, Math.min(1.5, v.pitch + dy * .01)); p = [e.clientX, e.clientY]; redraw(); });
  for (const n of ["pointerup", "pointercancel"]) el.addEventListener(n, () => { p = null; });
  el.tabIndex = 0;
  el.addEventListener("keydown", e => { const k = { ArrowLeft: [-.15, 0], ArrowRight: [.15, 0], ArrowUp: [0, -.15], ArrowDown: [0, .15] }[e.key]; if (!k) return; e.preventDefault(); setSpin(false); v.yaw += k[0]; v.pitch = Math.max(-1.5, Math.min(1.5, v.pitch + k[1])); redraw(); });
}
const rot = v => { const a = Math.cos(v.yaw), b = Math.sin(v.yaw), c = Math.cos(v.pitch), d = Math.sin(v.pitch); return [[a, -b, 0], [b * d, a * d, c], [b * c, a * c, -d]]; };   // rows: screen right, screen up, depth
export const GROUP_COLORS = { "Hippocampus & amygdala": "#f472b6", "Thalamus": "#34d399", "Basal ganglia": "#2dd4bf", "Cingulate": "#c084fc", "Insula": "#fb923c", "Frontal lobe": "#60a5fa", "Parietal lobe": "#fbbf24", "Occipital lobe": "#a3e635", "Temporal lobe": "#f87171", "Cerebellum & brainstem": "#94a3b8" };   // the app's own region colours
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);

export function atlasView(canvas, meta, buf, onPick) {
  const gl = canvas.getContext("webgl2", { antialias: true, preserveDrawingBuffer: false }); if (!gl) return null;
  const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x; };
  const prog = gl.createProgram();
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, `#version 300 es
in vec3 p; in vec3 m; in float r; uniform mat3 R; uniform float scale, asp; out vec3 q; flat out int id;
void main(){ vec3 v=R*(p/200.0-vec3(1.5,-17.0,11.0)); q=R*m; id=int(r+.5); gl_Position=vec4(v.x*scale/asp, v.y*scale, v.z*.008, 1.0); }`));
  gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, `#version 300 es
precision highp float; in vec3 q; flat in int id; uniform sampler2D colors; uniform bool pick,ghost; uniform int sel; out vec4 o;
void main(){ vec4 c=texelFetch(colors,ivec2(id,0),0); if((c.a<.5)!=ghost) discard; if(pick){o=vec4(float(id+1)/255.0,0,0,1);return;}
vec3 n=normalize(q); if(n.z>0.0) n=-n; vec3 e=vec3(0,0,-1);
float key=max(dot(n,normalize(vec3(-.45,.65,-.65))),0.0), fill=max(dot(n,normalize(vec3(.8,-.1,-.5))),0.0), rim=pow(1.0-max(dot(n,e),0.0),2.6), spec=pow(max(dot(n,normalize(normalize(vec3(-.45,.65,-.65))+e)),0.0),38.0);
if(ghost){o=vec4(vec3(.55,.34,.85)*rim*.17,1);return;}
vec3 k=id==sel?mix(c.rgb,vec3(1),.5):c.rgb; k=k*(.34+.6*key+.24*fill)+rim*k*.12+spec*vec3(.07); o=vec4(k,1); }`));
  gl.linkProgram(prog); gl.useProgram(prog);
  const n = meta.vertices, reg = new Float32Array(n); meta.regions.forEach((r, i) => reg.fill(i, r.v0, r.v0 + r.vn));
  const vb = (name, data, size, type) => { gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); const a = gl.getAttribLocation(prog, name); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, size, type, false, 0, 0); };
  vb("p", new Int16Array(buf, meta.triangles * 12, n * 3), 3, gl.SHORT); vb("m", new Int8Array(buf, meta.triangles * 12 + n * 6, n * 3), 3, gl.BYTE); vb("r", reg, 1, gl.FLOAT);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(buf, 0, meta.triangles * 3), gl.STATIC_DRAW);
  const U = k => gl.getUniformLocation(prog, k), v = { yaw: .7, pitch: .35, moved: 0 }, st = { group: "", sel: -1 };
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.enable(gl.DEPTH_TEST);
  function paint(pick) {
    const px = new Uint8Array(meta.regions.length * 4); meta.regions.forEach((r, i) => { const c = rgb(GROUP_COLORS[r.group] || "#999999"); px.set([c[0] * 255, c[1] * 255, c[2] * 255, !st.group || r.group === st.group ? 255 : 0], i * 4); });
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, meta.regions.length, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, px);
    const R = rot(v); gl.viewport(0, 0, canvas.width, canvas.height); gl.clearColor(0, 0, 0, 0); gl.clearDepth(1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniformMatrix3fv(U("R"), false, [R[0][0], R[1][0], R[2][0], R[0][1], R[1][1], R[2][1], R[0][2], R[1][2], R[2][2]]);
    gl.uniform1f(U("scale"), .0178 * Math.min(1, canvas.width / canvas.height / 1.08)); gl.uniform1f(U("asp"), canvas.width / canvas.height); gl.uniform1i(U("pick"), pick ? 1 : 0); gl.uniform1i(U("sel"), st.sel); gl.uniform1i(U("ghost"), 0); gl.drawElements(gl.TRIANGLES, meta.triangles * 3, gl.UNSIGNED_INT, 0);
    if (!st.group || pick) return;                        // the rest of the brain, as a faint glass shell
    gl.uniform1i(U("ghost"), 1); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false); gl.drawElements(gl.TRIANGLES, meta.triangles * 3, gl.UNSIGNED_INT, 0); gl.depthMask(true); gl.disable(gl.BLEND);
  }
  const draw = () => { const d = Math.min(2, devicePixelRatio || 1), w = Math.round(canvas.clientWidth * d), h = Math.round(canvas.clientHeight * d); if (!w) return; if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; } paint(false); };
  drag(canvas, v, draw);
  canvas.addEventListener("click", e => { if (v.moved > 6) return; const b = canvas.getBoundingClientRect(), px = new Uint8Array(4); paint(true); gl.readPixels(Math.floor((e.clientX - b.left) / b.width * canvas.width), Math.floor((1 - (e.clientY - b.top) / b.height) * canvas.height), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); st.sel = px[3] ? px[0] - 1 : -1; draw(); onPick(meta.regions[st.sel] || null); });
  return { draw, show(g) { st.group = g; st.sel = -1; onPick(null); draw(); } };
}
export function connectomeView(canvas, coords, labels, getEdges) {
  const v = { yaw: .6, pitch: .5, moved: 0 }, mid = [0, -18, 14];
  function draw() {
    const d = Math.min(2, devicePixelRatio || 1), w = canvas.clientWidth, h = canvas.clientHeight; if (!w) return;
    if (canvas.width !== Math.round(w * d) || canvas.height !== Math.round(h * d)) { canvas.width = Math.round(w * d); canvas.height = Math.round(h * d); }
    const g = canvas.getContext("2d"), R = rot(v), s = Math.min(w, h * .92) / 176; g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, h);
    const P = coords.map(c => { const q = c.map((x, i) => x - mid[i]), f = r => r[0] * q[0] + r[1] * q[1] + r[2] * q[2]; return { x: w / 2 + f(R[0]) * s, y: h / 2 - f(R[1]) * s, z: f(R[2]) }; });
    const E = getEdges(), top = Math.max(...E.map(e => Math.abs(e.v)), 1e-9), deg = new Float64Array(P.length), cx = w / 2, cy = h / 2;
    g.globalCompositeOperation = "lighter"; g.lineCap = "round";
    for (const e of E.slice().reverse()) {                // arcs bow away from the middle, so crossings stay readable
      const a = P[e.i], b = P[e.j], m = Math.abs(e.v) / top, near = Math.max(.35, Math.min(1, .75 - (a.z + b.z) / 260)), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2; deg[e.i] += m; deg[e.j] += m;
      g.strokeStyle = e.v > 0 ? "#4F9BFF" : "#FF4FA3"; g.beginPath(); g.moveTo(a.x, a.y); g.quadraticCurveTo(mx + (mx - cx) * .45, my + (my - cy) * .45, b.x, b.y);
      g.globalAlpha = .1 * m * near; g.lineWidth = 8 * m; g.stroke(); g.globalAlpha = (.2 + .7 * m) * near; g.lineWidth = .7 + 2 * m; g.stroke();
    }
    g.globalCompositeOperation = "source-over"; const most = Math.max(...deg, 1e-9), used = new Set(E.slice(0, 5).flatMap(e => [e.i, e.j]));
    P.map((p, i) => ({ ...p, i })).sort((a, b) => b.z - a.z).forEach(p => { const r = 2.6 + 4.4 * deg[p.i] / most; g.globalAlpha = .22; g.fillStyle = "#E9C8FF"; g.beginPath(); g.arc(p.x, p.y, r * 2.1, 0, 7); g.fill(); g.globalAlpha = Math.max(.5, Math.min(1, .85 - p.z / 200)); g.fillStyle = "#FFF5FF"; g.beginPath(); g.arc(p.x, p.y, r, 0, 7); g.fill(); });
    g.globalAlpha = 1;
    g.font = "13px -apple-system,sans-serif"; g.fillStyle = "#F3E2FF"; const placed = []; for (const i of used) { const p = P[i]; if (placed.some(q => Math.abs(q.x - p.x) < 84 && Math.abs(q.y - p.y) < 18)) continue; placed.push(p); g.lineWidth = 4; g.strokeStyle = "#0b0712cc"; g.strokeText(labels[i], p.x + 9, p.y - 7); g.fillText(labels[i], p.x + 9, p.y - 7); }
  }
  drag(canvas, v, draw); return { draw };
}
