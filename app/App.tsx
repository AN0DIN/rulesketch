import { useCallback, useEffect, useMemo, useState } from "react";
import { ReactFlowProvider } from "@xyflow/react";
import type { LoadedSketch } from "../src/format/schema.ts";
import { go, goIn, setSeveralMode, useRoute } from "./route.ts";
import { Sidebar, SIDEBAR_WIDTH, type ModuleSummary } from "./Sidebar.tsx";
import { TableView } from "./TableView.tsx";
import { MapView } from "./MapView.tsx";
import { SectionView } from "./SectionView.tsx";
import { Legend } from "./Legend.tsx";
import { shortLink } from "./Panel.tsx";
import { DiagnosticList } from "./Diagnostics.tsx";
import { countErrors, forPage } from "../src/format/diagnostics.ts";
import { WriteContext, type WriteState } from "./writing.ts";
import { applyReuses } from "../src/format/reuses.ts";

type Data = LoadedSketch & { key: string; folder: string; versions: Record<string, string>; write: { allowed: boolean; reason?: string } };

const NO_SERVER = (e: unknown) => `The rulesketch server does not answer (${(e as Error).message}). Next: run "pnpm dev <folder>" again in a terminal, or ask the owner to, then reload the page.`;

export function App() {
  const route = useRoute();
  const [d, setD] = useState<Data | null>(null);
  const [modules, setModules] = useState<{ several: boolean; modules: ModuleSummary[] } | null>(null);
  const [commentMode, setCommentMode] = useState(false);
  const [hideResolved, setHideResolved] = useState(true);
  const [failure, setFailure] = useState<string | null>(null);
  const [showErrors, setShowErrors] = useState(() => route.params.has("errors"));
  const several = !!modules?.several;
  const key = several ? route.module ?? modules?.modules[0]?.key : modules?.modules[0]?.key;

  const reloadModules = useCallback(async () => {
    try {
      setModules(await (await fetch("/api/modules", { cache: "no-store" })).json());
    } catch {}
  }, []);
  const loadModules = useCallback(async () => {
    try {
      const r = await fetch("/api/modules", { cache: "no-store" });
      const m = (await r.json()) as { several: boolean; modules: ModuleSummary[] };
      setSeveralMode(m.several);
      setModules(m);
      dispatchEvent(new HashChangeEvent("hashchange")); // re-read the address: module key first, or not
    } catch (e) {
      setFailure(NO_SERVER(e));
    }
  }, []);
  const load = useCallback(async () => {
    if (!modules) return;
    if (!key) return setD(null);
    try {
      const r = await fetch(`/api/sketch?module=${encodeURIComponent(key)}`, { cache: "no-store" });
      if (!r.ok) {
        setD(null);
        return setFailure(`Unknown module "${key}". Next: go back and choose a module.`);
      }
      const raw = (await r.json()) as Data;
      setD({ ...raw, ...applyReuses(raw) }); // reused definitions: shown with the original's text
      setFailure(null);
    } catch (e) {
      setFailure(NO_SERVER(e));
    }
  }, [modules, key]);
  useEffect(() => {
    loadModules();
  }, [loadModules]);
  useEffect(() => {
    load();
    const f = () => (load(), reloadModules());
    import.meta.hot?.on("rulesketch:change", f);
    return () => import.meta.hot?.off("rulesketch:change", f);
  }, [load, several]);

  const writeState = useMemo<WriteState | null>(
    () =>
      d && {
        versions: d.versions ?? {},
        module: several ? d.key : undefined,
        allowed: !!d.write?.allowed,
        reason: d.write?.reason,
        fileOf: (id) => (id === "" ? "module.yaml" : d.module.sections.find((s) => s.id === id)?.file ?? `${id}.yaml`),
        reload: async () => void (await Promise.all([load(), reloadModules()])),
      },
    [d, load, several, reloadModules],
  );

  useEffect(() => {
    document.title = d && key ? `${d.module.module}${route.section ? ` · ${route.section}` : ""} — rulesketch` : "rulesketch";
  }, [d, key, route.section]);

  // Comment mode: button or C key (outside text input); Esc to leave.
  useEffect(() => {
    const f = (ev: KeyboardEvent) => {
      const t = ev.target as HTMLElement;
      if (t.closest("textarea, input, [contenteditable]") || ev.metaKey || ev.ctrlKey || ev.altKey) return;
      if (ev.key === "c" || ev.key === "C") setCommentMode((x) => !x);
      if (ev.key === "Escape") setCommentMode(false);
    };
    addEventListener("keydown", f);
    return () => removeEventListener("keydown", f);
  }, []);
  // Several modules, address "#/": the first module (no home page any more, the left panel takes its place).
  useEffect(() => {
    if (several && !route.module && modules?.modules[0]) goIn(modules.modules[0].key);
  }, [several, route.module, modules]);

  const sidebar = modules && <Sidebar modules={modules.modules} several={several} moduleKey={key} route={route} reload={async () => void (await Promise.all([load(), reloadModules()]))} />;
  if (!d || (key && d.key !== key))
    return (
      <>
        {sidebar}
        <div className="empty" style={{ marginLeft: SIDEBAR_WIDTH }}>
          {failure ?? "Loading…"}
        </div>
      </>
    );
  const visible = forPage(d.diagnostics); // "agent" warnings (code, writing) stay in pnpm check
  const errors = countErrors(visible), warnings = visible.length - errors;
  if (!d.module.sections.length)
    return (
      <div className="unreadable">
        <h2>The sketch cannot be read</h2>
        <p className="muted">{d.folder}</p>
        <DiagnosticList d={d.diagnostics} c={d} />
        <p className="muted">Next: fix these files; the page updates by itself. Details: "pnpm check" on this folder.</p>
      </div>
    );
  const entry = route.section ? d.module.sections.find((s) => s.id === route.section) : undefined;
  const sec = route.section ? d.sections[route.section] : undefined;
  const tab = route.section ? d.tables?.[route.section] : undefined;
  const link = sec?.section.code[0] ?? tab?.table.code[0];

  return (
    <WriteContext.Provider value={writeState}>
      {sidebar}
      <header>
        <nav className="breadcrumb">
          <a href="#/" onClick={(e) => (e.preventDefault(), go())}>
            {d.module.module}
          </a>
          {route.section && (
            <>
              <span className="sep">›</span>
              <span className="cur">
                {route.section} · {sec?.section.title ?? tab?.table.title ?? entry?.title ?? "unknown section"}
              </span>
            </>
          )}
        </nav>
        <button className={`comment-button${commentMode ? " active" : ""}`} onClick={() => setCommentMode(!commentMode)} title="Comment mode (C key): click a block, an arrow, a card or empty space to drop a comment">
          {commentMode ? "Click to comment · Esc" : "＋ Comment (C)"}
        </button>
        <label className="hide-resolved" title="Also show resolved comments">
          <input type="checkbox" checked={!hideResolved} onChange={() => setHideResolved(!hideResolved)} /> resolved
        </label>
        {!route.section && d.module.memo.length > 0 && (
          <div className="memo" title="Key figures of the module (memo, in module.yaml)">
            {d.module.memo.map((v, i) => (
              <span key={i}>
                {v.name} <b>{v.value}</b>
              </span>
            ))}
          </div>
        )}
        {link && <span className="header-code">{shortLink(link)}</span>}
      </header>
      {visible.length > 0 && (
        <div className={`errors${errors ? "" : " warnings-only"}`}>
          <button onClick={() => setShowErrors(!showErrors)}>
            {errors > 0 && `${errors} error${errors > 1 ? "s" : ""}`}
            {errors > 0 && warnings > 0 && ", "}
            {warnings > 0 && `${warnings} warning${warnings > 1 ? "s" : ""}`} in the sketch {showErrors ? "▴" : "▾"}
          </button>
          {showErrors && (
            <>
              <DiagnosticList d={visible} c={d} />
              <p className="d-next">Next: fix the files shown; the page updates by itself.</p>
            </>
          )}
        </div>
      )}
      <main>
        <ReactFlowProvider key={`${key}/${route.section ?? "map"}`}>
          {!route.section ? (
            <MapView c={d} route={route} mode={commentMode} hideResolved={hideResolved} />
          ) : tab ? (
            <TableView tab={tab} c={d} route={route} mode={commentMode} hideResolved={hideResolved} />
          ) : sec ? (
            <SectionView sec={sec} c={d} route={route} commentMode={commentMode} hideResolved={hideResolved} />
          ) : (
            <div className="empty">
              {entry && entry.state === "written" ? (
                <div className="unreadable in-page">
                  <h2>
                    {entry.id} · {entry.title}: unreadable file
                  </h2>
                  <DiagnosticList d={d.diagnostics.filter((x) => x.file === (entry.file ?? `${entry.id}.yaml`) || x.message.includes(`section ${entry.id} `))} c={d} />
                  <p className="muted">Next: fix this file; the section shows as soon as it is valid.</p>
                </div>
              ) : entry ? (
                <>
                  <b>
                    {entry.id} · {entry.title}
                  </b>
                  <br />
                  Section not written yet.
                </>
              ) : (
                <>Unknown section "{route.section}".</>
              )}
              <br />
              <a href="#/" onClick={(e) => (e.preventDefault(), go())}>
                Back to the map
              </a>
            </div>
          )}
        </ReactFlowProvider>
      </main>
      <Legend />
    </WriteContext.Provider>
  );
}
