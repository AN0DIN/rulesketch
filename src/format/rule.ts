// What the canvas cannot show about a rule: its history, what else it touches, and how the agent finds it.
// Pure module: used by the block's small window (app/Popover.tsx) and by the tests.
import type { Block, CodeLink, Comment, LoadedSketch, Section } from "./schema.ts";
import type { DisplayedBlock } from "./reuses.ts";

const titleOf = (c: LoadedSketch, id: string) => c.module.sections.find((s) => s.id === id)?.title ?? id;

/** One line of history per settled comment, and per agent notice. */
export function historyOf(b: Block): { date?: string; text: string }[] {
  const lastOwnerReply = (x: Comment) => [...x.replies].reverse().find((r) => r.author === "owner")?.text;
  return b.comments.flatMap((x): { date?: string; text: string }[] => {
    if (x.author === "owner") return x.resolved ? [{ date: x.date, text: `You: ${x.text}` }] : [];
    if (x.awaits === "nothing") return [{ date: x.date, text: `Agent: ${x.observed ?? x.question ?? ""}` }];
    if (!x.resolved) return [];
    const reply = lastOwnerReply(x);
    return [{ date: x.date, text: reply ? `${x.question ?? x.observed} You answered: ${reply}` : `Agent: ${x.question ?? x.observed}` }];
  });
}

/** What else this rule touches, computed from the sketch: nothing to write by hand. */
export function reachOf(c: LoadedSketch, secId: string, b: Block): { text: string; section: string; ref?: string }[] {
  const out: { text: string; section: string; ref?: string }[] = [];
  const from = (b as DisplayedBlock).reusedFrom;
  if (from) out.push({ text: `Written once in ${titleOf(c, from.section)}: edit it there`, section: from.section, ref: from.ref });
  for (const [sid, s] of Object.entries(c.sections))
    for (const x of s.blocks) {
      if (x.reuses === b.id) out.push({ text: `Same definition used in ${titleOf(c, sid)}: changing it here changes it there`, section: sid, ref: x.id });
      const entersHere = x.type === "next" && (x.target === b.id || (x.target === secId && b.type === "when" && b.pace === "entry"));
      if (entersHere && sid !== secId) out.push({ text: `Reached from ${titleOf(c, sid)}`, section: sid, ref: x.id });
    }
  return out;
}

/** What the agent needs to find the rule: its id, its code links, its trigger. */
export function agentReference(b: Block, sec: Section): string {
  const links: CodeLink[] = b.code.length ? b.code : sec.section.code;
  return [b.id, ...links.map((l) => `${l.file}${l.symbol ? `:${l.symbol}` : l.lines ? `:${l.lines}` : ""}`), b.trigger && `trigger: ${b.trigger}`].filter(Boolean).join(" · ");
}
