import type { Block } from "./schema.ts";
/** Text shown in the shape: “shown” · text (or “shown” (detail) if the text is in parentheses). */
export function displayText(b: Pick<Block, "text" | "shown">): string {
  if (!b.shown) return b.text;
  if (!b.text) return `“${b.shown}”`;
  return b.text.startsWith("(") ? `“${b.shown}” ${b.text}` : `“${b.shown}” · ${b.text}`;
}

/** Reference of a NEXT block: “→ K2 · Plating” or “→ K2.3”. */
export function nextReference(b: Pick<Block, "target">, sectionTitle: (id: string) => string | undefined): string {
  if (!b.target) return "→ ?";
  const t = sectionTitle(b.target);
  return t ? `→ ${b.target} · ${t}` : `→ ${b.target}`;
}
/** Detail of a NEXT block, in small print under the reference: “shown” then text. */
export function nextDetail(b: Pick<Block, "text" | "shown">): string {
  return [b.shown && `“${b.shown}”`, b.text].filter(Boolean).join(" · ");
}
