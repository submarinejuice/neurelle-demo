// What the demo keeps: in this browser only (localStorage), or in memory if that is blocked.
const mem = new Map(), KEY = "neurelle-demo:";
export function get(k, fallback) { try { const v = localStorage.getItem(KEY + k); return v == null ? (mem.get(k) ?? fallback) : JSON.parse(v); } catch { return mem.get(k) ?? fallback; } }
export function set(k, v) { mem.set(k, v); try { localStorage.setItem(KEY + k, JSON.stringify(v)); } catch { /* private window: memory only */ } }
export function clearAll() { mem.clear(); try { for (const k of Object.keys(localStorage)) if (k.startsWith(KEY)) localStorage.removeItem(k); } catch { /* nothing stored */ } }
export const events = [];
export function log(tool, detail, ms = 0, ok = true) { events.push({ at: new Date(), tool, detail, ms, ok }); if (events.length > 400) events.shift(); }
export const facts = () => get("facts", []);
export function remember(text, how) { const f = facts(); if (f.some(x => x.text === text && !x.retired)) return; f.push({ id: Date.now() + "-" + f.length, text, how }); set("facts", f); }
export function retire(id) { set("facts", facts().map(x => x.id === id ? { ...x, retired: true } : x)); }
