// Schema of the rulesketch format (version 1).
// A sketch folder = module.yaml + one YAML file per written section.
// Positions are not stored here: they are computed, and any manual
// adjustments go in <section>.layout.json (optional).
import { z } from "zod";
import type { Diagnostic } from "./diagnostics.ts";

export const BLOCK_TYPES = ["when", "question", "action", "stop", "next", "definition"] as const;
export type BlockType = (typeof BLOCK_TYPES)[number];

const shortText = z.string().trim().min(1);

/** Pace of a WHEN block: when this start happens, in plain words. */
export const PACES = {
  continuous: { short: "continuously", long: "continuously, without stopping" },
  event: { short: "on an event", long: "once, when an event happens" },
  scheduled: { short: "at a set time", long: "at a set time or interval" },
  entry: { short: "from another section", long: "entered from another section" },
} as const;
export type Pace = keyof typeof PACES;
const PACE_NAMES = Object.keys(PACES) as [Pace, ...Pace[]];

export const CodeLink = z.strictObject({
  file: shortText,
  symbol: shortText.optional(),
  lines: z.union([z.string(), z.number()]).transform(String).optional(),
  fingerprint: z.string().optional(),
  note: z.string().optional(),
});
export type CodeLink = z.infer<typeof CodeLink>;

const shortDate = z.union([z.string(), z.date()]).transform((d) => (d instanceof Date ? d.toISOString().slice(0, 10) : d));
export const AUTHORS = ["owner", "agent"] as const;
export type Author = (typeof AUTHORS)[number];

/** Reply in a comment thread. */
export const Reply = z.strictObject({
  text: shortText,
  author: z.enum(AUTHORS).default("owner"),
  date: shortDate.optional(),
});
export type Reply = z.infer<typeof Reply>;

/**
 * Comment ("like Figma"): a pin and its thread. The ONLY comment mechanism of the format.
 * What it refers to: the element that holds the list (block, table row), or, when it is free,
 * the section / the map, with an anchor (`near` / `on`).
 * - Owner comment: `text`.
 * - Agent comment: `awaits` (what it expects from the owner), then `observed` (what the product does, with a real example),
 *   `problem` (why it is a problem), `question` (answered in a few words) and, for a choice, `options` (A, B, C,
 *   including "leave as is", exactly one `recommended: true`). The answer is a reply in the thread, then `resolved: true`.
 * - `at: { dx, dy }`: pin position, in px, from the top-left corner of the anchor (block, map card…).
 * - `arrow: <id>` (on a block): the pin sits on this block's arrow to that id.
 * - `near: <id>` (free comment of a section or of the map): nearest anchoring block (or section, on the map).
 * - `on: <section>` (map comment): attached to this section's card.
 */
/** What the agent expects from the owner. Labels shown in the tool: AWAIT_LABELS. */
export const AWAITS = ["choice", "information", "opinion", "nothing"] as const;
export type Awaits = (typeof AWAITS)[number];
export const AWAIT_LABELS: Record<Awaits, { label: string; short: string }> = {
  choice: { label: "Choice needed", short: "Choice" },
  information: { label: "Information needed", short: "Info" },
  opinion: { label: "Opinion wanted", short: "Opinion" },
  nothing: { label: "For your information", short: "i" },
};
/** Option of a choice. `rule`: the new block text if this option is chosen (proposed by the agent, shown
 * to the owner; the tool writes it into the block along with the reply). No `rule` for "leave as is". */
export const CommentOption = z.strictObject({ key: z.string(), text: shortText, recommended: z.boolean().optional(), rule: shortText.optional() });

/** Status of a rule (block): who set it. Inherited from the section header, then from module.yaml; absent everywhere: not shown. */
export const STATUSES = ["decided", "provisional", "in_code"] as const;
export type Status = (typeof STATUSES)[number];
export const STATUS_LABELS: Record<Status, { short: string; long: string }> = {
  decided: { short: "decided", long: "Decided by the owner" },
  provisional: { short: "provisional", long: "Provisional: chosen by Claude, waiting for your approval" },
  in_code: { short: "already in code", long: "Already in code: the code already works this way" },
};
const status = z.enum(STATUSES, { error: (e) => `unknown status "${String(e.input)}" (expected: ${STATUSES.join(", ")})` }).optional();

export const Comment = z.strictObject({
  text: shortText.optional(),
  awaits: z.enum(AWAITS, { error: (e) => `unknown awaits "${String(e.input)}" (expected: ${AWAITS.join(", ")})` }).optional(),
  observed: shortText.optional(),
  problem: shortText.optional(),
  question: shortText.optional(),
  options: z.array(CommentOption).optional(),
  author: z.enum(AUTHORS, { error: (e) => `unknown author "${String(e.input)}" (expected: owner, agent)` }).default("owner"),
  date: shortDate.optional(),
  resolved: z.boolean().default(false),
  replies: z.array(Reply).default([]),
  at: z.strictObject({ dx: z.number(), dy: z.number() }).optional(),
  arrow: z.string().optional(),
  near: z.string().optional(),
  on: z.string().optional(),
});
export type Comment = z.infer<typeof Comment>;
const comments = z.array(Comment).default([]);

export const SyncState = z.strictObject({
  status: z.enum(["up_to_date", "sketch_ahead", "code_ahead", "unknown"]),
  checked_on: z.union([z.string(), z.date()]).transform((d) => (d instanceof Date ? d.toISOString().slice(0, 10) : d)).optional(),
});

/** A named number: module memo item, or row of a definition's table (values). */
export const Value = z.strictObject({
  name: shortText,
  value: z.union([z.string(), z.number()]).transform(String),
  effect: z.string().optional(), // definition: what the user sees
});
export type Value = z.infer<typeof Value>;

export const Link = z.strictObject({
  block: shortText,
  answer: z.string().optional(),
});

export const Block = z.strictObject({
  id: shortText,
  type: z.enum(BLOCK_TYPES, { error: (e) => `unknown type "${String(e.input)}" (expected: ${BLOCK_TYPES.join(", ")})` }),
  text: z.string().default(""),
  // What the user reads on screen, without quotes (they are added when displayed).
  shown: z.string().optional(),
  to: z.array(Link).default([]),
  defines: z.string().optional(), // definition: id of the block that uses the term
  term: z.string().optional(), // definition: the defined term
  values: z.array(Value).default([]), // definition: the numbers, as a table (outside the text)
  reuses: z.string().optional(), // definition: id of a definition from another section, reused as is
  target: z.string().optional(), // next: a section ("K2") or a block ("K2.3")
  pace: z.enum(PACE_NAMES, { error: (e) => `unknown pace "${String(e.input)}" (expected: ${PACE_NAMES.join(", ")})` }).optional(), // when: required (convention check)
  trigger: z.string().optional(), // when: technical path that triggers it, for code readers
  see: z.array(shortText).default([]), // table rows cited: "K.omelette", or "module:K.omelette" for another module
  code: z.array(CodeLink).default([]),
  status, // status of the rule (otherwise the section's, then the module's)
  comments,
});
export type Block = z.infer<typeof Block>;

export const Section = z.strictObject({
  section: z.strictObject({
    id: shortText,
    title: shortText,
    sync: SyncState.optional(),
    code: z.array(CodeLink).default([]),
    status, // default status of the section's rules
    comments, // free comments of the section (anchor: near)
  }),
  blocks: z.array(Block).min(1),
});
export type Section = z.infer<typeof Section>;

/** "Table" page: a list (not a flow). Declared columns, one row per item. */
export const Column = z.strictObject({
  id: z.string().regex(/^[a-z][a-z0-9_]*$/, "column id: lowercase letters, digits and _ (e.g. brings)"),
  title: shortText,
});
export const Row = z.strictObject({
  id: shortText, // stable id, prefixed with the page id (e.g. K.omelette)
  cells: z.record(z.string(), z.union([z.string(), z.number()]).transform(String)),
  code: z.array(CodeLink).default([]),
  comments,
});
export type Row = z.infer<typeof Row>;
export const Table = z.strictObject({
  table: z.strictObject({
    id: shortText,
    title: shortText,
    code: z.array(CodeLink).default([]),
    comments, // comments on the whole page
  }),
  columns: z.array(Column).min(1),
  rows: z.array(Row).min(1),
});
export type Table = z.infer<typeof Table>;

export const KINDS = ["flow", "table"] as const;

export const SectionEntry = z.strictObject({
  id: shortText,
  kind: z.enum(KINDS, { error: (e) => `unknown kind "${String(e.input)}" (expected: flow, table)` }).default("flow"),
  title: shortText, // short title, for the map
  state: z.enum(["written", "planned"]),
  file: z.string().optional(), // default <id>.yaml
  summary: z.string().optional(), // one sentence (15 words at most), shown on the map
});

export const Module = z.strictObject({
  schema: z.literal(1),
  module: shortText,
  summary: z.string().optional(), // one sentence, shown in the modules panel
  status, // default status of the module's rules
  sample: z.boolean().optional(), // sample module (example, tests): hidden when a folder of several modules is opened
  comments, // map comments: on a section card (on) or free (near)
  sections: z.array(SectionEntry).min(1),
  memo: z.array(Value).default([]), // the few key numbers of the module, shown on the map
  map: z
    .strictObject({
      links: z
        .array(z.strictObject({ from: shortText, to: shortText, text: z.string().optional(), double: z.boolean().optional() }))
        .default([]),
    })
    .default({ links: [] }),
});
export type Module = z.infer<typeof Module>;

// Optional layout adjustments: { "K1.9": { "x": 1200, "y": 800 } }
export const Layout = z.record(z.string(), z.strictObject({ x: z.number(), y: z.number() }));
export type Layout = z.infer<typeof Layout>;

/** What the server sends to the interface. */
export interface LoadedSketch {
  module: Module;
  sections: Record<string, Section>;
  tables: Record<string, Table>; // pages of kind "table", by id
  layouts: Record<string, Layout>;
  diagnostics: Diagnostic[]; // reading, schema and convention: a single check (src/format/analyze.ts)
}

/** A comment of the module, wherever it is. Empty `section` = map. No `ref` = free comment (or page comment). */
export interface PlacedComment { key: string; section: string; ref?: string; index: number; kind: "map" | "flow" | "table"; c: Comment }

/** Stable key in the address (?comment=…): section, ref (or "_"), position in the list. */
export const commentKey = (section: string, ref: string | undefined, index: number) => `${section || "map"}~${ref ?? "_"}~${index}`;

export function allComments(c: Pick<LoadedSketch, "module" | "sections" | "tables">): PlacedComment[] {
  const out: PlacedComment[] = [];
  const add = (section: string, ref: string | undefined, kind: PlacedComment["kind"], list: Comment[]) =>
    list.forEach((x, index) => out.push({ key: commentKey(section, ref, index), section, ref, index, kind, c: x }));
  add("", undefined, "map", c.module.comments ?? []);
  for (const s of c.module.sections) {
    const sec = c.sections[s.id], tab = c.tables?.[s.id];
    if (sec) {
      add(s.id, undefined, "flow", sec.section.comments);
      for (const b of sec.blocks) add(s.id, b.id, "flow", b.comments);
    }
    if (tab) {
      add(s.id, undefined, "table", tab.table.comments);
      for (const r of tab.rows) add(s.id, r.id, "table", r.comments);
    }
  }
  return out;
}
export const countOpen = (p: { c: Comment }[]) => p.filter((x) => !x.c.resolved).length;
/** The comment waits for an owner reply: agent, open, awaits something other than "nothing",
 * and the owner did not reply last. Only this case counts in the tool's counters. */
export const awaitsReply = (c: Comment) => !c.resolved && c.author === "agent" && !!c.awaits && c.awaits !== "nothing" && c.replies.at(-1)?.author !== "owner";
export const countAwaited = (p: { c: Comment }[]) => p.filter((x) => awaitsReply(x.c)).length;
/** One-line reading of a comment (list, tooltip). */
export const commentSummary = (c: Comment) => c.question ?? c.text ?? c.observed ?? "";
/** Number of open comments in a list. */
export const openCount = (list: Comment[]) => list.filter((x) => !x.resolved).length;

/** Effective status of a rule: its own, otherwise the section's, otherwise the module's. */
export const statusOf = (b: Pick<Block, "status">, sec: Pick<Section, "section">, m: Pick<Module, "status">): Status | undefined => b.status ?? sec.section.status ?? m.status;
