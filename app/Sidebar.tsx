// Fixed left panel: modules and sections (one click to switch), counters of open comments,
// and at the top the list of all comments (all modules), where you can reply and resolve without navigating.
import { useState } from "react";
import { AWAIT_LABELS, awaitsReply, commentSummary, type PlacedComment } from "../src/format/schema.ts";
import { goIn, type Route } from "./route.ts";
import { Thread, Pin, awaitsLabel, placeOf } from "./Comments.tsx";
import type { WriteState } from "./writing.ts";

export const SIDEBAR_WIDTH = 264;

export interface ModuleSummary {
  key: string; module: string; summary?: string; open: number;
  sections: { id: string; title: string; kind: "flow" | "table"; open: number }[];
  comments: PlacedComment[];
  versions: Record<string, string>; write: { allowed: boolean; reason?: string }; files: Record<string, string>;
}

/** Writing into a module from the list (same mechanism as in the page). */
export function stateOf(m: ModuleSummary, several: boolean, reload: () => Promise<void>): WriteState {
  return { versions: m.versions, module: several ? m.key : undefined, allowed: m.write.allowed, reason: m.write.reason, fileOf: (s) => (s === "" ? "module.yaml" : m.files[s] ?? `${s}.yaml`), reload };
}

/** Where to go to see a comment: the section (or the table row), thread open. */
export function goToComment(m: ModuleSummary, p: PlacedComment, several: boolean) {
  const toRow = p.kind === "table" && p.ref;
  goIn(several ? m.key : undefined, p.section || undefined, toRow ? p.ref : undefined, p.key);
}

function Count({ n }: { n: number }) {
  return n > 0 ? <span className="comment-count" title={`${n} agent question${n > 1 ? "s" : ""} waiting for your reply`}>{n}</span> : null;
}

/** Filter of the list by what the comment awaits. */
const KINDS = {
  all: { name: "All", keep: () => true },
  awaited: { name: "Your turn to reply", keep: (p: PlacedComment) => awaitsReply(p.c) },
  choice: { name: AWAIT_LABELS.choice.label, keep: (p: PlacedComment) => p.c.author === "agent" && p.c.awaits === "choice" },
  information: { name: AWAIT_LABELS.information.label, keep: (p: PlacedComment) => p.c.author === "agent" && p.c.awaits === "information" },
  opinion: { name: AWAIT_LABELS.opinion.label, keep: (p: PlacedComment) => p.c.author === "agent" && p.c.awaits === "opinion" },
  nothing: { name: AWAIT_LABELS.nothing.label, keep: (p: PlacedComment) => p.c.author === "agent" && (p.c.awaits ?? "nothing") === "nothing" },
  mine: { name: "Yours", keep: (p: PlacedComment) => p.c.author === "owner" },
} as const;
type Kind = keyof typeof KINDS;

export function Sidebar({ modules, several, moduleKey, route, reload }: { modules: ModuleSummary[]; several: boolean; moduleKey?: string; route: Route; reload: () => Promise<void> }) {
  const [view, setView] = useState<"modules" | "comments">("modules");
  const [filter, setFilter] = useState<"open" | "resolved">("open");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [kind, setKind] = useState<Kind>("all");
  const keep = (p: PlacedComment) => (filter === "open" ? !p.c.resolved : p.c.resolved) && KINDS[kind].keep(p);
  const total = modules.reduce((n, m) => n + m.open, 0);
  return (
    <nav className="sidebar" style={{ width: SIDEBAR_WIDTH }}>
      <button className={`sidebar-entry${view === "comments" ? " active" : ""}`} onClick={() => setView(view === "comments" ? "modules" : "comments")}>
        Comments <Count n={total} />
        <span className="sidebar-arrow">{view === "comments" ? "✕" : "›"}</span>
      </button>
      {view === "comments" ? (
        <div className="sidebar-comments">
          <div className="filter">
            <button className={filter === "open" ? "active" : ""} onClick={() => setFilter("open")}>
              Open
            </button>
            <button className={filter === "resolved" ? "active" : ""} onClick={() => setFilter("resolved")}>
              Resolved
            </button>
          </div>
          <div className="filter filter-kind">
            {(Object.keys(KINDS) as Kind[]).map((g) => (
              <button key={g} className={kind === g ? "active" : ""} onClick={() => setKind(g)}>
                {KINDS[g].name}
              </button>
            ))}
          </div>
          {modules.map((m) => {
            const list = m.comments.filter(keep);
            if (!list.length) return null;
            const e = stateOf(m, several, reload);
            return (
              <section key={m.key}>
                {modules.length > 1 && <h3>{m.module}</h3>}
                {list.map((p) => {
                  const k = `${m.key}|${p.key}`;
                  return (
                    <div key={k} className={`bc-item${expanded === k ? " expanded" : ""}`}>
                      <button
                        className="bc-summary"
                        onClick={() => {
                          setExpanded(expanded === k ? null : k);
                          goToComment(m, p, several);
                        }}
                      >
                        <Pin p={p} />
                        <span className="bc-text">
                          <span className="bc-place">
                            {awaitsLabel(p.c) && <span className={`bc-awaits awaits-${p.c.awaits}${awaitsReply(p.c) ? " live" : ""}`}>{awaitsLabel(p.c)}</span>}
                            {placeOf(p)}
                          </span>
                          <span className="bc-excerpt">{commentSummary(p.c)}</span>
                        </span>
                      </button>
                      {expanded === k && <Thread p={p} e={e} />}
                    </div>
                  );
                })}
              </section>
            );
          })}
          {!modules.some((m) => m.comments.some(keep)) && (
            <p className="muted sidebar-empty">{filter === "open" ? "No open comments" : "No resolved comments"}{kind !== "all" ? " of this kind." : "."}</p>
          )}
        </div>
      ) : (
        <ul className="sidebar-modules">
          {modules.map((m) => {
            const current = m.key === moduleKey;
            const to = (section?: string) => goIn(several ? m.key : undefined, section);
            return (
              <li key={m.key} className={current ? "current" : ""}>
                <a className={`bm-module${current && !route.section ? " active" : ""}`} href="#" onClick={(ev) => (ev.preventDefault(), to())} title={m.summary}>
                  <span>{m.module}</span>
                  <Count n={m.open} />
                </a>
                <ul>
                  {m.sections.map((s) => (
                    <li key={s.id}>
                      <a className={current && route.section === s.id ? "active" : ""} href="#" onClick={(ev) => (ev.preventDefault(), to(s.id))}>
                        <span className="bm-id">{s.kind === "table" ? "▤" : ""}{s.id}</span>
                        <span className="bm-title">{s.title}</span>
                        <Count n={s.open} />
                      </a>
                    </li>
                  ))}
                </ul>
              </li>
            );
          })}
        </ul>
      )}
    </nav>
  );
}
