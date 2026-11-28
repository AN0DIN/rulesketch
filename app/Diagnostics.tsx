import type { LoadedSketch } from "../src/format/schema.ts";
import { position, type Diagnostic } from "../src/format/diagnostics.ts";
import { go } from "./route.ts";

/** Plain list of diagnostics; clicking a diagnostic that targets a shown block opens that block. */
export function DiagnosticList({ d, c }: { d: Diagnostic[]; c: LoadedSketch }) {
  const sectionOf = (x: Diagnostic) => {
    const s = c.module.sections.find((s) => (s.file ?? `${s.id}.yaml`) === x.file);
    return s && x.ref && c.sections[s.id]?.blocks.some((b) => b.id === x.ref) ? s.id : undefined;
  };
  return (
    <ul className="diagnostics">
      {d.map((x, i) => {
        const sec = sectionOf(x);
        return (
          <li key={i} className={x.severity}>
            <div>
              <span className="d-pos">{position(x)}</span>{" "}
              {sec ? (
                <a href="#" onClick={(e) => (e.preventDefault(), go(sec, x.ref))}>
                  {x.message}
                </a>
              ) : (
                x.message
              )}
            </div>
            <div className="d-hint">{x.hint}</div>
          </li>
        );
      })}
    </ul>
  );
}
