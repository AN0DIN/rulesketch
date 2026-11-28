// Reused definitions ("reuses: K.K8"): for display, the block receives the term, text and values
// of the original, and keeps where it comes from. Pure module; the loaded sketch is not modified (copy).
import type { Block, LoadedSketch } from "./schema.ts";

export type DisplayedBlock = Block & { reusedFrom?: { ref: string; section: string } };

export function applyReuses(c: LoadedSketch): LoadedSketch {
  const origins = new Map<string, { b: Block; section: string }>();
  for (const [id, sec] of Object.entries(c.sections)) for (const b of sec.blocks) if (b.type === "definition" && !b.reuses) origins.set(b.id, { b, section: id });
  if (!Object.values(c.sections).some((s) => s.blocks.some((b) => b.reuses))) return c;
  const sections = Object.fromEntries(
    Object.entries(c.sections).map(([id, sec]) => [
      id,
      {
        ...sec,
        blocks: sec.blocks.map((b): DisplayedBlock => {
          const o = b.type === "definition" && b.reuses ? origins.get(b.reuses) : undefined;
          if (!o) return b;
          return { ...b, term: b.term || o.b.term, text: b.text || o.b.text, values: b.values.length ? b.values : o.b.values, reusedFrom: { ref: o.b.id, section: o.section } };
        }),
      },
    ]),
  );
  return { ...c, sections };
}
