import { useEffect, useState } from "react";

/**
 * Direct address for each screen.
 * One module: #/ (map), #/K1 (section or table), #/K1/K1.5 (block or row).
 * Several modules: the same addresses preceded by the module key: #/kitchen/K1/K1.5 (#/: first module).
 * Options: ?comment=<comment key> (open thread), ?layout=elk, ?all, ?errors, ?legend.
 */
export interface Route { module?: string; section?: string; block?: string; params: URLSearchParams }

let several = false;
/** Called by the app once it knows whether several modules are open. */
export function setSeveralMode(yes: boolean) {
  several = yes;
}

export function readRoute(): Route {
  const h = decodeURIComponent(location.hash.replace(/^#\/?/, ""));
  const [path, q = ""] = h.split("?");
  const parts = path.split("/").filter(Boolean);
  const module = several ? parts.shift() : undefined;
  const [section, block] = parts;
  return { module, section, block, params: new URLSearchParams(q) };
}

function setHash(parts: (string | undefined)[], comment?: string) {
  const p = readRoute().params;
  p.delete("comment");
  if (comment) p.set("comment", comment);
  const q = p.toString();
  location.hash = `/${parts.filter(Boolean).join("/")}${q ? `?${q}` : ""}`;
}

/** In the open module: map (no argument), section, block or row; `comment`: thread to open. */
export function go(section?: string, block?: string, comment?: string) {
  setHash([readRoute().module, section, block], comment);
}
/** To a screen of a given module (several modules) or of the open module. */
export function goIn(module: string | undefined, section?: string, block?: string, comment?: string) {
  setHash([several ? module : undefined, section, block], comment);
}
/** Follows a "see": `K.omelette` (row of the open module, page given by `section`) or `pantry:P.eggs`
 * (other module; the page is the id prefix, rule of the ID_OUTSIDE_SECTION check). */
export function goSee(v: string, section?: string) {
  const i = v.indexOf(":");
  if (i < 0) return section && go(section, v);
  const ref = v.slice(i + 1);
  goIn(v.slice(0, i), ref.split(".")[0], ref);
}
/** Address (for an href link) of a screen of the open module. */
export function address(section?: string, block?: string) {
  return `#/${[readRoute().module, section, block].filter(Boolean).join("/")}`;
}

export function useRoute(): Route {
  const [r, setR] = useState(readRoute);
  useEffect(() => {
    const f = () => setR(readRoute());
    addEventListener("hashchange", f);
    return () => removeEventListener("hashchange", f);
  }, []);
  return r;
}

/** Opens (or closes, with no argument) a comment thread without changing screen. */
export function withThread(comment?: string) {
  const r = readRoute();
  setHash([r.module, r.section, r.block], comment);
}
