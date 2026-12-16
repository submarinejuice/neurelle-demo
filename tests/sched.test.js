import test from "node:test"; import assert from "node:assert/strict";
import { Cluster, parseTime } from "../js/sched.js";
const spec = o => ({ name: "x", array: 8, mem: 2, time: 60, ...o });
const running = c => c.tasks().filter(t => t.state === "RUNNING").length;

test("fills 8 CPUs and queues the rest", () => {
  const c = new Cluster(); c.submit(spec({ array: 12 }), 0); c.tick(0);
  assert.equal(running(c), 8); assert.equal(c.tasks()[11].reason, "Resources");
});
test("memory limits packing before CPUs do", () => { const c = new Cluster(); c.submit(spec({ mem: 8 }), 0); c.tick(0); assert.equal(running(c), 4); });
test("a small job backfills around a large one", () => {
  const c = new Cluster(); c.submit(spec({ array: 3, mem: 12, time: 30 }), 0); const j = c.submit(spec({ array: 1, mem: 2 }), 0); c.tick(0);
  assert.equal(running(c), 3); assert.equal(j.tasks[0].state, "RUNNING");
});
test("the time limit ends a task", () => { const c = new Cluster(); c.submit(spec({ array: 1, time: 5 }), 0); c.tick(0); assert.equal(c.tick(5).timedOut.length, 1); assert.equal(c.tasks()[0].state, "TIMEOUT"); });
test("memory above 4 GB bills as extra CPUs", () => { const c = new Cluster(), j = c.submit(spec({ array: 1, mem: 8 }), 0); c.tick(0); c.finish(j.tasks[0], "COMPLETED", 10); assert.equal(c.used(99), 20); });
test("a job that could overspend the allocation is refused", () => { const c = new Cluster({ limitCpuSec: 100 }); assert.throws(() => c.submit(spec({ array: 2 }), 0), /CPU-minutes left/); });
test("bad requests are refused", () => {
  const c = new Cluster();
  for (const o of [{ array: 0 }, { array: 33 }, { mem: 17 }, { mem: 0 }, { time: NaN }, { time: 999 }]) assert.throws(() => c.submit(spec(o), 0));
});
test("cancel frees the CPUs and bills only what ran", () => { const c = new Cluster(), j = c.submit(spec(), 0); c.tick(0); assert.equal(c.cancel(j, 3).length, 8); assert.equal(running(c), 0); assert.equal(c.used(50), 24); });
test("times parse", () => { assert.equal(parseTime("1:30"), 90); assert.ok(Number.isNaN(parseTime("90"))); });
