// Layout audit: measures what makes a section hard to read, on every sketch found under the given folders.
// Usage: pnpm audit:layout <folder>... [--json]   (lower score = easier to read; 0 = no crossing, no detour, no upward arrow)
import { resolve } from "node:path";
import { findModules, loadSketch } from "../src/format/load.ts";
import { sectionGeometry, definitionFaults, mapGeometry, type Geometry } from "../src/layout/geometry.ts";
import { approxMeasurer } from "../src/layout/measure.ts";
import { checkRouting, segments, type Segment } from "../src/layout/routing.ts";

export interface Audit { crossings: number; bends: number; maxBends: number; upward: number; detour: number; shared: number; faults: number; width: number; height: number; score: number; worst: string[] }

const horiz = (s: Segment) => s.a[1] === s.b[1];
function cross(s: Segment, u: Segment): boolean {
  if (horiz(s) === horiz(u)) return false;
  const [h, v] = horiz(s) ? [s, u] : [u, s];
  const x = v.a[0], y = h.a[1];
  const inH = x > Math.min(h.a[0], h.b[0]) + 1 && x < Math.max(h.a[0], h.b[0]) - 1;
  const inV = y > Math.min(v.a[1], v.b[1]) + 1 && y < Math.max(v.a[1], v.b[1]) - 1;
  return inH && inV;
}
function overlapLen(s: Segment, u: Segment): number {
  if (horiz(s) !== horiz(u)) return 0;
  const k = horiz(s) ? 1 : 0, o = 1 - k;
  if (s.a[k] !== u.a[k]) return 0;
  return Math.max(0, Math.min(Math.max(s.a[o], s.b[o]), Math.max(u.a[o], u.b[o])) - Math.max(Math.min(s.a[o], s.b[o]), Math.min(u.a[o], u.b[o])));
}

export function audit(g: Geometry, defFaults: string[] = [], flow: "down" | "right" = "down"): Audit {
  const worst: string[] = [];
  const ids = Object.keys(g.paths);
  const conn = new Map(g.connections.map((c) => [c.id, c]));
  let crossings = 0, bends = 0, maxBends = 0, upward = 0, detour = 0, shared = 0;
  for (let m = 0; m < ids.length; m++)
    for (let n = m + 1; n < ids.length; n++) {
      const a = segments(g.paths[ids[m]].points), b = segments(g.paths[ids[n]].points);
      const sameTarget = conn.get(ids[m])!.to === conn.get(ids[n])!.to;
      for (const s of a) for (const u of b) {
        if (cross(s, u)) { crossings++; worst.push(`crossing ${ids[m]} × ${ids[n]}`); }
        if (sameTarget) shared += overlapLen(s, u);
      }
    }
  for (const id of ids) for (const s of segments(g.paths[id].points)) for (const r of g.reserved) if (cross(s, r)) { crossings++; worst.push(`${id} crosses a dotted line`); }
  for (const id of ids) {
    const c = conn.get(id)!, p = g.paths[id].points, k = p.length - 2;
    bends += k; maxBends = Math.max(maxBends, k);
    if (k >= 3) worst.push(`${id}: ${k} bends`);
    const s = g.boxes[c.from], t = g.boxes[c.to];
    if (!c.back && (flow === "down" ? t.y + t.h <= s.y + 1 : t.x + t.w <= s.x + 1)) { upward++; worst.push(`${id} goes ${flow === "down" ? "up" : "left"} without being a loop`); }
    const len = segments(p).reduce((L, x) => L + Math.abs(x.a[0] - x.b[0]) + Math.abs(x.a[1] - x.b[1]), 0);
    const direct = Math.abs(t.x + t.w / 2 - (s.x + s.w / 2)) + Math.max(0, Math.abs(t.y + t.h / 2 - (s.y + s.h / 2)) - (s.h + t.h) / 2);
    const extra = Math.max(0, len - direct - 40);
    if (extra > 250 && !c.back) worst.push(`${id}: detour of ${Math.round(extra)} px`);
    detour += extra;
  }
  const faults = checkRouting(g.boxes, g.connections, g.paths, g.reserved).concat(defFaults);
  worst.push(...faults);
  const bx = Object.values(g.r.boxes);
  const width = Math.round(Math.max(...bx.map((b) => b.x + b.w)) - Math.min(...bx.map((b) => b.x)));
  const height = Math.round(Math.max(...bx.map((b) => b.y + b.h)) - Math.min(...bx.map((b) => b.y)));
  const score = Math.round(crossings * 10 + Math.max(0, bends - ids.length) * 2 + upward * 8 + detour / 50 + shared / 40 + faults.length * 20);
  return { crossings, bends, maxBends, upward, detour: Math.round(detour), shared: Math.round(shared), faults: faults.length, width, height, score, worst };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2), json = args.includes("--json");
  const rows: (Audit & { where: string; blocks: number; arrows: number })[] = [];
  for (const dir of args.filter((a) => !a.startsWith("--"))) {
    for (const m of findModules(resolve(dir), { withSamples: true }).modules) {
      const c = loadSketch(m.folder);
      const title = (id: string) => c.module.sections.find((s) => s.id === id)?.title;
      if (c.module.map.links.length) rows.push({ where: `${m.folder.replace(/.*Projects\//, "")}:map`, blocks: c.module.sections.length, arrows: c.module.map.links.length, ...audit(mapGeometry(c, approxMeasurer), [], "right") });
      for (const [id, sec] of Object.entries(c.sections)) {
        const g = sectionGeometry(sec, c.layouts[id], approxMeasurer, title);
        rows.push({ where: `${m.folder.replace(/.*Projects\//, "")}:${id}`, blocks: sec.blocks.length, arrows: g.connections.length, ...audit(g, definitionFaults(sec, g.r)) });
      }
    }
  }
  rows.sort((a, b) => b.score - a.score);
  if (json) console.log(JSON.stringify(rows, null, 2));
  else for (const r of rows) console.log(`${String(r.score).padStart(4)}  ${r.where.padEnd(70)} blocks ${r.blocks} arrows ${r.arrows} | cross ${r.crossings} bends ${r.bends} (max ${r.maxBends}) up ${r.upward} detour ${r.detour} shared ${r.shared} faults ${r.faults} | ${r.width}×${r.height}`);
  const t = rows.reduce((s, r) => ({ score: s.score + r.score, crossings: s.crossings + r.crossings, faults: s.faults + r.faults, bends: s.bends + r.bends }), { score: 0, crossings: 0, faults: 0, bends: 0 });
  if (!json) console.log(`TOTAL score ${t.score} · crossings ${t.crossings} · bends ${t.bends} · faults ${t.faults} · ${rows.length} sections`);
}
