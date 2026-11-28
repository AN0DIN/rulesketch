// "Table" page as cards: the list of rows on the left, the card of the chosen row on the right
// (column title on the left, value on the right, empty fields hidden, text never split mid-word).
// Comparison view (the whole table) only while it stays readable: COMPARISON_MAX_COLUMNS columns at most.
// Comment mode: a click on the card attaches the comment to the row; elsewhere, to the whole page.
import { useEffect, useMemo, useState } from "react";
import { countAwaited, allComments, type LoadedSketch, type PlacedComment, type Table } from "../src/format/schema.ts";
import { address, go, withThread, type Route } from "./route.ts";
import { Code } from "./Panel.tsx";
import { Thread, NewThread, Pin } from "./Comments.tsx";
import { write, useWrite } from "./writing.ts";

export const COMPARISON_MAX_COLUMNS = 4;
/** Empty cell: nothing, or a lone dash ("—" = nothing in inventories). */
export const emptyCell = (v?: string) => !v || /^\s*[—–-]?\s*$/.test(v);

export function TableView({ tab, c, route, mode, hideResolved }: { tab: Table; c: LoadedSketch; route: Route; mode: boolean; hideResolved: boolean }) {
  const e = useWrite();
  const id = tab.table.id;
  const comparisonPossible = tab.columns.length <= COMPARISON_MAX_COLUMNS;
  const comparison = comparisonPossible && route.params.has("compare");
  const sel = tab.rows.find((l) => l.id === route.block) ?? (comparison ? undefined : tab.rows[0]);
  const [draft, setDraft] = useState<{ ref?: string; place: string } | null>(null);
  const comments = useMemo(() => allComments(c).filter((p) => p.section === id), [c, id]);
  const of = (ref?: string) => comments.filter((p) => p.ref === ref && (!hideResolved || !p.c.resolved || p.key === route.params.get("comment")));
  const citedBy = useMemo(() => {
    const m = new Map<string, { section: string; block: string }[]>();
    for (const [s, sec] of Object.entries(c.sections)) for (const b of sec.blocks) for (const v of b.see) m.set(v, [...(m.get(v) ?? []), { section: s, block: b.id }]);
    return m;
  }, [c]);
  useEffect(() => {
    if (sel) document.getElementById(`row-${sel.id}`)?.scrollIntoView({ block: "nearest" });
  }, [sel]);
  const open = route.params.get("comment") ?? undefined;
  const thread = comments.find((p) => p.key === open);
  const save = async (text: string) => {
    if (!e || !draft) return { ok: false as const, message: "Read only." };
    const r = await write(e, id, { action: "comment_add", ref: draft.ref, text });
    if (r.ok) setDraft(null);
    return r;
  };
  const Pins = ({ list }: { list: PlacedComment[] }) => (
    <span className="card-pins">
      {list.map((p) => (
        <Pin key={p.key} p={p} active={p.key === open} onClick={() => withThread(p.key === open ? undefined : p.key)} />
      ))}
    </span>
  );
  const Threads = ({ list }: { list: PlacedComment[] }) =>
    thread && list.includes(thread) ? <Thread key={thread.key} p={thread} e={e} close={() => withThread()} /> : null;
  const NewHere = ({ rowRef }: { rowRef?: string }) =>
    draft && draft.ref === rowRef ? <NewThread place={draft.place} save={save} cancel={() => setDraft(null)} /> : null;

  return (
    <div
      className={`canvas cards-page${mode ? " comment-mode" : ""}`}
      onClick={() => mode && setDraft({ place: `${id} · whole page` })}
    >
      <div className="cards-head">
        <h1>{tab.table.title}</h1>
        <Pins list={of(undefined)} />
        {comparisonPossible && (
          <a className="p-link toggle" href={`${address(id)}${comparison ? "" : "?compare"}`} onClick={(ev) => ev.stopPropagation()}>
            {comparison ? "card view" : "comparison view"}
          </a>
        )}
      </div>
      <div className="cards-page-thread">
        <Threads list={of(undefined)} />
        <NewHere />
      </div>
      {comparison ? (
        <table className="table">
          <thead>
            <tr>
              <th>Id</th>
              {tab.columns.map((col) => (
                <th key={col.id}>{col.title}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {tab.rows.map((l) => (
              <tr key={l.id} onClick={(ev) => (ev.stopPropagation(), go(id, l.id))}>
                <td className="t-ref">{l.id}</td>
                {tab.columns.map((col) => (
                  <td key={col.id}>{emptyCell(l.cells[col.id]) ? "" : l.cells[col.id]}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className="cards">
          <ul className="cards-list">
            {tab.rows.map((l) => {
              const n = countAwaited(comments.filter((p) => p.ref === l.id));
              return (
                <li key={l.id} id={`row-${l.id}`} className={l.id === sel?.id ? "sel" : ""}>
                  <a href={address(id, l.id)} onClick={(ev) => (ev.preventDefault(), ev.stopPropagation(), go(id, l.id))}>
                    <span className="cl-name" title={l.cells[tab.columns[0].id] || l.id}>{l.cells[tab.columns[0].id] || l.id}</span>
                    <span className="cl-ref">{l.id}</span>
                    {n > 0 && <span className="comment-count">{n}</span>}
                  </a>
                </li>
              );
            })}
          </ul>
          {sel && (
            <article
              className="card"
              onClick={(ev) => {
                if (!mode) return;
                ev.stopPropagation();
                setDraft({ ref: sel.id, place: sel.id });
              }}
            >
              <div className="card-head">
                <h2>{sel.cells[tab.columns[0].id] || sel.id}</h2>
                <span className="cl-ref">{sel.id}</span>
                <Pins list={of(sel.id)} />
              </div>
              <Threads list={of(sel.id)} />
              <NewHere rowRef={sel.id} />
              <dl>
                {tab.columns.slice(1).filter((col) => !emptyCell(sel.cells[col.id])).map((col) => (
                  <div key={col.id} className="card-field">
                    <dt>{col.title}</dt>
                    <dd>{sel.cells[col.id]}</dd>
                  </div>
                ))}
              </dl>
              {(citedBy.get(sel.id) ?? []).length > 0 && (
                <div className="card-field">
                  <dt>Cited by</dt>
                  <dd>
                    {citedBy.get(sel.id)!.map((x) => (
                      <a key={x.block} className="p-goto" href={address(x.section, x.block)} onClick={(ev) => (ev.preventDefault(), ev.stopPropagation(), go(x.section, x.block))}>
                        {x.block}{" "}
                      </a>
                    ))}
                  </dd>
                </div>
              )}
              <details className="card-code">
                <summary>Code</summary>
                {(sel.code.length ? sel.code : tab.table.code).map((l, i) => (
                  <Code key={i} l={l} />
                ))}
                {!sel.code.length && !tab.table.code.length && <div className="p-note">no link to the code</div>}
              </details>
            </article>
          )}
        </div>
      )}
    </div>
  );
}
