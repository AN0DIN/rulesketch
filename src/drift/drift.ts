// Drift check between the sketch and the code: mechanical, no agent. Pure module (reading is injected).
import type { LoadedSketch, CodeLink } from "../format/schema.ts";
import { fingerprint, findSymbol } from "./symbol.ts";

export const CATEGORIES = {
  up_to_date: { drift: false, advice: "Nothing to do." },
  no_fingerprint: { drift: false, advice: "Symbol found, never fingerprinted: check that the block tells the truth, then run again with --update to write the fingerprint." },
  lines_only: { drift: false, advice: "Link without a symbol: cannot be checked when the code moves. Add “symbol” (name of the function, property or class)." },
  code_changed: { drift: true, advice: "The symbol's text changed since the last fingerprint: reread the code and the block; fix the block (or add a comment), then --accept <id>." },
  link_lost: { drift: true, advice: "File or symbol not found: find where the code went and fix the link; never remove the link without telling the owner." },
  ambiguous_symbol: { drift: true, advice: "Several definitions of this name (overloads, or the same name in two classes): write “Class.Name”." },
  block_without_link: { drift: false, advice: "For information: neither the block nor its section points to the code." },
} as const;
export type Category = keyof typeof CATEGORIES;

export interface Finding {
  category: Category;
  section: string;
  ref: string; // block id, or section id for a section link
  index?: number; // position of the link in code[]
  file?: string;
  symbol?: string;
  sketch_lines?: string;
  code_lines?: string; // lines found
  sketch_fingerprint?: string;
  code_fingerprint?: string;
  evidence: string; // file:line (code if found, otherwise sketch)
  message: string;
}

export type Reader = (relativePath: string) => string | null;

const BLOCKS_TO_LINK = new Set(["question", "action", "stop"]);

export function checkDrift(c: Pick<LoadedSketch, "module" | "sections">, read: Reader): Finding[] {
  const out: Finding[] = [];
  for (const [secId, sec] of Object.entries(c.sections)) {
    const f = c.module.sections.find((s) => s.id === secId)?.file ?? `${secId}.yaml`;
    const links: { ref: string; links: CodeLink[] }[] = [{ ref: secId, links: sec.section.code }];
    for (const b of sec.blocks) links.push({ ref: b.id, links: b.code });
    for (const { ref, links: ls } of links)
      ls.forEach((l, index) => out.push(examine(secId, ref, index, l, read, f)));
    if (!sec.section.code.length) {
      const without = sec.blocks.filter((b) => BLOCKS_TO_LINK.has(b.type) && !b.code.length).map((b) => b.id);
      if (without.length)
        out.push({ category: "block_without_link", section: secId, ref: without.join(", "), evidence: f, message: `${without.length} block(s) without a link, section without a link` });
    }
  }
  return out;
}

function examine(section: string, ref: string, index: number, l: CodeLink, read: Reader, sketchFile: string): Finding {
  const base = { section, ref, index, file: l.file, symbol: l.symbol, sketch_lines: l.lines, sketch_fingerprint: l.fingerprint };
  const sketchStart = l.lines ? String(l.lines).split("-")[0] : "?";
  const text = read(l.file);
  if (text === null)
    return { ...base, category: "link_lost", evidence: `${sketchFile} (${ref})`, message: `file not found: ${l.file}` };
  if (!l.symbol) {
    const nb = text.split("\n").length;
    const [a, b] = String(l.lines ?? "").split("-").map(Number);
    if (!l.lines || !a || a > nb || (b && b > nb))
      return { ...base, category: "link_lost", evidence: `${l.file}:${l.lines ?? "?"}`, message: `lines ${l.lines ?? "missing"} outside the file (${nb} lines)` };
    return { ...base, category: "lines_only", evidence: `${l.file}:${a}`, message: `lines ${l.lines} without a symbol` };
  }
  const r = findSymbol(text, l.symbol, l.file);
  if (!r.found && r.reason === "missing")
    return { ...base, category: "link_lost", evidence: `${l.file}:${sketchStart}`, message: `symbol “${l.symbol}” not found in ${l.file}` };
  if (!r.found)
    return { ...base, category: "ambiguous_symbol", evidence: r.lines.map((x) => `${l.file}:${x}`).join(" "), message: `“${l.symbol}” defined ${r.lines.length} times (lines ${r.lines.join(", ")})` };
  const e = r.span;
  const lines = e.start === e.end ? String(e.start) : `${e.start}-${e.end}`;
  const fp = fingerprint(e.text, l.file);
  const moved = l.lines && String(l.lines) !== lines ? ` (sketch: ${l.lines})` : "";
  const common = { ...base, code_lines: lines, code_fingerprint: fp, evidence: `${l.file}:${e.start}` };
  if (!l.fingerprint) return { ...common, category: "no_fingerprint", message: `“${l.symbol}” lines ${lines}${moved}, fingerprint ${fp} to write` };
  if (l.fingerprint !== fp) return { ...common, category: "code_changed", message: `“${l.symbol}” lines ${lines}${moved}: fingerprint ${l.fingerprint} → ${fp}` };
  return { ...common, category: "up_to_date", message: `“${l.symbol}” lines ${lines}${moved}` };
}

export const countDrifts = (cs: Finding[]) => cs.filter((x) => CATEGORIES[x.category].drift).length;
