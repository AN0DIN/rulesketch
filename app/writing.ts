// Sends writes to the server (comments, texts). The token comes from the page served by rulesketch.
import { createContext, useContext } from "react";

export interface WriteState {
  versions: Record<string, string>;
  module?: string; // module key (several modules open)
  allowed: boolean;
  reason?: string;
  /** File of a section; empty section: the map (module.yaml). */
  fileOf: (section: string) => string;
  reload: () => Promise<void>;
}
export const WriteContext = createContext<WriteState | null>(null);
export const useWrite = () => useContext(WriteContext);

export type WriteResult = { ok: true } | { ok: false; conflict?: boolean; message: string };

const token = () => document.querySelector<HTMLMetaElement>('meta[name="rulesketch-token"]')?.content ?? "";

export async function write(e: WriteState, section: string, op: Record<string, unknown>): Promise<WriteResult> {
  try {
    const r = await fetch("/api/write", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Rulesketch-Token": token() },
      body: JSON.stringify({ module: e.module, section, version: e.versions[e.fileOf(section)], ...op }),
    });
    const body = await r.json().catch(() => ({ message: `Unreadable response (${r.status}).` }));
    if (r.ok) {
      await e.reload();
      return { ok: true };
    }
    if (r.status === 409) await e.reload();
    return { ok: false, conflict: r.status === 409, message: body.message ?? `Error ${r.status}.` };
  } catch (x) {
    return { ok: false, message: `The server does not answer (${(x as Error).message}).` };
  }
}
