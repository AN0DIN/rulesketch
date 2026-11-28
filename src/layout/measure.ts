// Block size computation so that text wraps INSIDE the shape.
// Measuring uses the same font as the display (the browser's 2D canvas).
import type { BlockType } from "../format/schema.ts";

export const FONT = '13px -apple-system, "Segoe UI", system-ui, sans-serif';
export const FONT_BOLD = '600 13px -apple-system, "Segoe UI", system-ui, sans-serif';
export const LINE = 17;

export type Measurer = (text: string, bold?: boolean) => number;

let ctx: CanvasRenderingContext2D | null = null;
export const browserMeasurer: Measurer = (t, bold) => {
  ctx ??= document.createElement("canvas").getContext("2d")!;
  ctx.font = bold ? FONT_BOLD : FONT;
  return ctx.measureText(t).width;
};

/** Estimate without a browser (tests): a little wider than the real font. */
export const approxMeasurer: Measurer = (t, bold) => t.length * (bold ? 7.6 : 7.1);

/** Number of lines of a text wrapped at spaces within a given width (optional bold prefix). */
export function countLines(m: Measurer, text: string, width: number, boldPrefix = ""): number {
  const words: [string, boolean][] = [
    ...boldPrefix.split(/\s+/).filter(Boolean).map((w): [string, boolean] => [w, true]),
    ...text.split(/\s+/).filter(Boolean).map((w): [string, boolean] => [w, false]),
  ];
  if (!words.length) return 0;
  let lines = 1, x = 0;
  const space = m(" ");
  for (const [word, bold] of words) {
    const w = m(word, bold);
    if (x === 0) x = w;
    else if (x + space + w <= width) x += space + w;
    else { lines++; x = w; }
    while (x > width) { lines++; x -= width; } // word longer than the line
  }
  return lines;
}

// Inner margins per shape (px). Text area = width - left - right.
export const SHAPE_SIZES: Record<BlockType, { w: number; l: number; r: number; hMin: number; v: number }> = {
  when: { w: 290, l: 26, r: 26, hMin: 74, v: 14 },
  action: { w: 290, l: 14, r: 14, hMin: 70, v: 12 },
  stop: { w: 290, l: 30, r: 30, hMin: 74, v: 12 },
  next: { w: 210, l: 20, r: 18, hMin: 46, v: 6 }, // discreet: a pointer, not a step
  question: { w: 300, l: 0, r: 0, hMin: 120, v: 0 },
  definition: { w: 330, l: 12, r: 20, hMin: 60, v: 10 },
};
export const MARGIN = 6; // safety: measuring is a little stricter than rendering

/**
 * Values table of a definition (11.5 px font, value in bold).
 * Columns sized on their content: never narrower than their longest word
 * (no break inside a word); if the note is too narrow for that, it widens.
 * Beyond TABLE_THRESHOLD rows, the note shows only the first ROWS_SHOWN (the panel shows everything).
 */
export const SMALL_LINE = 15;
export const CELL_PAD = 8; // 4 px right margin in each cell + measuring safety
export const TABLE_THRESHOLD = 4;
export const ROWS_SHOWN = 3;
const MAX_ZONE = 470; // beyond this, an oversized word may still be broken
export interface ValueRow { name: string; value: string; effect?: string }
const cells = (v: ValueRow, withEffect: boolean) => [v.name, v.value, ...(withEffect ? [v.effect ?? ""] : [])];
const small = (m: Measurer): Measurer => (t, b) => m(t, b) * 0.9;

/** Rows shown in a note and number of hidden rows. */
export function shownRows<T>(values: T[]): { shown: T[]; hidden: number } {
  if (values.length <= TABLE_THRESHOLD) return { shown: values, hidden: 0 };
  return { shown: values.slice(0, ROWS_SHOWN), hidden: values.length - ROWS_SHOWN };
}

/** Width (px) of each column for a given zone, and the minimum zone needed. */
export function tableColumns(m: Measurer, values: ValueRow[], zone: number): { cols: number[]; zone: number } {
  const withEffect = values.some((v) => v.effect), p = small(m);
  const n = withEffect ? 3 : 2;
  const mins = Array(n).fill(0), pref = Array(n).fill(0);
  for (const v of values)
    cells(v, withEffect).forEach((c, i) => {
      const bold = i === 1;
      const words = c.split(/\s+/).filter(Boolean);
      mins[i] = Math.max(mins[i], ...words.map((w) => p(w, bold) + CELL_PAD));
      pref[i] = Math.max(pref[i], p(c, bold) + CELL_PAD);
    });
  const sMin = mins.reduce((a, b) => a + b, 0), sPref = pref.reduce((a, b) => a + b, 0);
  if (sMin >= zone) {
    const z = Math.min(Math.ceil(sMin), MAX_ZONE);
    return { cols: mins.map((c) => (c * z) / sMin), zone: z };
  }
  if (sPref <= zone) {
    const cols = [...pref];
    cols[n - 1] += zone - sPref; // the rest goes to the last column
    return { cols, zone };
  }
  const k = (zone - sMin) / (sPref - sMin);
  return { cols: mins.map((c, i) => c + (pref[i] - c) * k), zone };
}

function valuesHeight(m: Measurer, values: ValueRow[], cols: number[]): number {
  if (!values.length) return 0;
  const { shown, hidden } = shownRows(values);
  const withEffect = values.some((v) => v.effect), p = small(m);
  let n = 0;
  for (const v of shown) n += Math.max(1, ...cells(v, withEffect).map((c, i) => countLines((t) => p(t, i === 1), c, cols[i] - CELL_PAD + 2)));
  return n * SMALL_LINE + shown.length * 2 + 8 + (hidden ? SMALL_LINE + 4 : 0);
}

/** Size of a block and width of its text area. The id takes a line of its own (except for definitions). */
export function blockSize(m: Measurer, type: BlockType, text: string, ref: string, term?: string, smallText = "", values: ValueRow[] = []) {
  const f = SHAPE_SIZES[type];
  if (type === "question") {
    // An a×b rectangle fits in the W×H diamond if a/W + b/H ≤ 1. Take a = 0.56 W.
    for (const w of [300, 340, 380]) {
      const a = Math.round(w * 0.56);
      const n = countLines(m, text, a - MARGIN) + 1;
      const b = n * LINE + 4;
      const h = Math.max(f.hMin, Math.ceil(b / 0.44));
      if (n <= 4 || w === 380) return { w, h, zone: a };
    }
  }
  const zone = f.w - f.l - f.r;
  if (type === "next") {
    // id in small (12 px), pointer "→ K · Kitchen" (13 px), optional detail in small
    const [main, ...rest] = text.split("\n");
    const n = countLines(m, main, zone - MARGIN);
    const n2 = rest.length ? countLines((t, g) => m(t, g) * 0.93, rest.join(" "), zone - MARGIN) : 0;
    return { w: f.w, h: Math.max(f.hMin, 14 + n * LINE + n2 * 15 + 2 * f.v + 4), zone };
  }
  if (type === "definition") {
    // the note widens if the table does not fit without breaking a word
    const t = values.length ? tableColumns(m, shownRows(values).shown, zone - MARGIN) : undefined;
    const z = t ? Math.max(zone, Math.ceil(t.zone + MARGIN)) : zone;
    const n = countLines(m, text, z - MARGIN, `${ref} · ${term ?? ""}:`);
    const np = smallText ? countLines((t, g) => m(t, g) * 0.9, smallText, z - MARGIN) : 0; // "defined in …"
    return { w: f.w + (z - zone), h: Math.max(f.hMin, n * LINE + np * SMALL_LINE + (t ? valuesHeight(m, values, t.cols) : 0) + 2 * f.v + 8), zone: z };
  }
  const n = countLines(m, text, zone - MARGIN) + 1;
  // small line(s) under the text (trigger of a WHEN)
  const np = smallText ? countLines(m, smallText, zone - MARGIN) : 0;
  return { w: f.w, h: Math.max(f.hMin, n * LINE + np * 15 + 2 * f.v + 8), zone };
}
