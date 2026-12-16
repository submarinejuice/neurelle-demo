// A tiny Slurm-like scheduler. Pure state, no timers and no DOM: the page calls
// tick(now) and starts a real Web Worker for each task it returns.
export const MEM_PER_CPU = 4;                     // GB that bill as one CPU
export const ACTIVE = new Set(["PENDING", "RUNNING"]);

export function parseTime(s) {                    // "M:SS" or "H:MM:SS" -> seconds
  const p = String(s).trim().split(":").map(Number);
  if (p.length < 2 || p.length > 3 || p.some(x => !Number.isInteger(x) || x < 0)) return NaN;
  return p.reduce((a, x) => a * 60 + x, 0);
}
export const fmtTime = s => { s = Math.max(0, Math.floor(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };

export class Cluster {
  constructor({ nodes, limitCpuSec, maxTime = 300, maxArray = 32 } = {}) {
    this.nodes = (nodes || [{ name: "mini01", cpus: 4, mem: 16 }, { name: "mini02", cpus: 4, mem: 16 }]).map(n => ({ ...n }));
    this.limit = limitCpuSec ?? 1200; this.maxTime = maxTime; this.maxArray = maxArray;
    this.jobs = []; this.next = 1001;
  }
  static billing(mem) { return Math.max(1, mem / MEM_PER_CPU); }   // one CPU per task, or its memory share if larger
  tasks() { return this.jobs.flatMap(j => j.tasks); }
  load(node) {
    const t = this.tasks().filter(t => t.state === "RUNNING" && t.node === node.name);
    return { cpus: t.length, mem: t.reduce((s, x) => s + x.job.mem, 0), tasks: t };
  }
  used(now) { return this.tasks().reduce((s, t) => s + (t.start == null ? 0 : ((t.end ?? now) - t.start) * t.job.billing), 0); }
  reserved(now) {                                 // the most that active tasks could still spend
    return this.tasks().filter(t => ACTIVE.has(t.state)).reduce((s, t) => s + (t.job.time - (t.start == null ? 0 : now - t.start)) * t.job.billing, 0);
  }
  submit(spec, now) {
    const { array, mem, time } = spec, big = Math.max(...this.nodes.map(n => n.mem));
    if (!Number.isInteger(array) || array < 1) throw new Error("the array needs at least 1 task");
    if (array > this.maxArray) throw new Error(`array is too large: at most ${this.maxArray} tasks per job`);
    if (!(mem > 0)) throw new Error("memory per task must be more than 0 GB");
    if (mem > big) throw new Error(`requested node configuration is not available: the largest node has ${big} GB`);
    if (!(time > 0)) throw new Error("the time limit must look like M:SS");
    if (time > this.maxTime) throw new Error(`requested time limit is over the maximum of ${fmtTime(this.maxTime)}`);
    const billing = Cluster.billing(mem), ask = array * time * billing, left = this.limit - this.used(now) - this.reserved(now);
    if (ask > left) throw new Error(`the allocation has ${Math.max(0, left / 60).toFixed(1)} CPU-minutes left, and this job could use up to ${(ask / 60).toFixed(1)}`);
    const job = { ...spec, id: this.next++, billing, submitted: now };
    job.tasks = Array.from({ length: array }, (_, i) => ({ job, index: i, state: "PENDING", reason: "Priority", node: null, start: null, end: null, progress: 0, log: [] }));
    this.jobs.push(job);
    return job;
  }
  tick(now) {                                     // -> { started, timedOut }
    const timedOut = this.tasks().filter(t => t.state === "RUNNING" && now - t.start >= t.job.time);
    for (const t of timedOut) this.finish(t, "TIMEOUT", now);
    const started = [];
    for (const t of this.tasks()) {               // oldest first; a smaller job may fill a gap (backfill)
      if (t.state !== "PENDING") continue;
      const node = this.nodes.find(n => { const l = this.load(n); return l.cpus < n.cpus && l.mem + t.job.mem <= n.mem; });
      if (!node) { t.reason = "Resources"; continue; }
      Object.assign(t, { state: "RUNNING", reason: "", node: node.name, start: now });
      started.push(t);
    }
    return { started, timedOut };
  }
  finish(t, state, now) { if (!ACTIVE.has(t.state)) return false; if (t.start != null) t.end = now; t.state = state; t.reason = ""; return true; }
  cancel(job, now) { return job.tasks.filter(t => { const ran = t.state === "RUNNING"; return this.finish(t, "CANCELLED", now) && ran; }); }
  static state(job) {
    const s = job.tasks.map(t => t.state);
    if (s.includes("RUNNING")) return "RUNNING";
    if (s.includes("PENDING")) return s.some(x => x === "COMPLETED") ? "RUNNING" : "PENDING";
    return ["FAILED", "TIMEOUT", "CANCELLED"].find(x => s.includes(x)) || "COMPLETED";
  }
}
