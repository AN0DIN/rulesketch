// Local rulesketch server.
// - listens on 127.0.0.1 only, and refuses any request whose Host or Origin is not the interface (guard.ts);
// - opens one module, or several (a folder holding several projects: home page);
// - only reads the files of the sketch folders (module.yaml, section YAML, *.layout.json);
// - notifies the interface when one of these files changes on disk;
// - writes (comments, texts) only through POST /api/write: session token required,
//   section file declared, located directly in the opened rulesketch/ folder (write.ts).
import type { IncomingMessage } from "node:http";
import { randomBytes } from "node:crypto";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer, type Plugin, type ViteDevServer } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { loadSketch, findModules, type OpenModule } from "../src/format/load.ts";
import { countErrors } from "../src/format/diagnostics.ts";
import { countAwaited, allComments, type PlacedComment } from "../src/format/schema.ts";
import { checkRequest } from "./guard.ts";
import { TOKEN_HEADER, writeAllowed, handleWrite, versions } from "./write.ts";

const toolRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function headers(req: IncomingMessage) {
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  return { host: one(req.headers.host), origin: one(req.headers.origin), secFetchSite: one(req.headers["sec-fetch-site"]) };
}

/** Summary of a module for the home page. */
export function moduleSummary(m: OpenModule) {
  const c = loadSketch(m.folder);
  const points = allComments(c);
  const perSection = (id: string) => countAwaited(points.filter((p) => p.section === id || (p.section === "" && p.c.on === id)));
  return {
    key: m.key, module: c.module.module, summary: c.module.summary,
    sections: c.module.sections.map((s) => ({ id: s.id, title: s.title, kind: s.kind, open: perSection(s.id) })),
    open: countAwaited(points),
    comments: points as PlacedComment[],
    // to reply or resolve from the list, without opening the module
    versions: versions(m.folder), write: writeAllowed(m.folder),
    files: Object.fromEntries(c.module.sections.map((s) => [s.id, s.file ?? `${s.id}.yaml`])),
    errors: countErrors(c.diagnostics), warnings: c.diagnostics.length - countErrors(c.diagnostics),
  };
}

type Opened = { several: boolean; modules: OpenModule[] };

function plugin(read: () => Opened, port: () => number, token: string): Plugin {
  let opened = read();
  /** Re-reads the list (a module added to the folder shows up without restarting); keeps the old one if it becomes unreadable. */
  const reread = () => {
    try {
      opened = read();
    } catch {}
    return opened;
  };
  /** The module a request targets: ?module=<key> (or field "module"), optional if there is only one. */
  const pick = (key: unknown): OpenModule | undefined => {
    const o = reread();
    if (key === undefined || key === null || key === "") return o.several ? undefined : o.modules[0];
    return o.modules.find((m) => m.key === key);
  };
  return {
    name: "rulesketch",
    // The token is only readable by the page served here (another origin cannot read this page).
    transformIndexHtml: () => [{ tag: "meta", attrs: { name: "rulesketch-token", content: token }, injectTo: "head" }],
    configureServer(server) {
      // Guard, before everything else (interface files included).
      server.middlewares.use((req, res, next) => {
        const refusal = checkRequest(headers(req), port());
        if (!refusal) return next();
        res.statusCode = 403;
        res.setHeader("Content-Type", "text/plain; charset=utf-8");
        res.end(refusal);
      });
      // Same guard for the live-reload connection (WebSocket).
      server.httpServer?.prependListener("upgrade", (req, socket) => {
        const refusal = checkRequest(headers(req), port());
        if (refusal) {
          socket.write(`HTTP/1.1 403 Forbidden\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n${refusal}`);
          socket.destroy();
        }
      });
      const json = (res: import("node:http").ServerResponse, status: number, body: object) => {
        res.statusCode = status;
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        res.setHeader("Cache-Control", "no-store");
        res.end(JSON.stringify(body));
      };
      server.middlewares.use("/api/modules", (req, res) => {
        if (req.method !== "GET") return json(res, 405, { message: "Only the GET method is accepted here." });
        reread();
        json(res, 200, { several: opened.several, modules: opened.modules.map(moduleSummary) });
      });
      server.middlewares.use("/api/sketch", (req, res) => {
        if (req.method !== "GET") {
          res.statusCode = 405;
          res.end("Only the GET method is accepted here; to write: POST /api/write.");
          return;
        }
        const m = pick(new URL(req.url ?? "/", "http://x").searchParams.get("module"));
        if (!m) return json(res, 404, { message: `Unknown module. Open modules: ${opened.modules.map((x) => x.key).join(", ")}.` });
        const folder = m.folder;
        const c = loadSketch(folder);
        json(res, 200, { ...c, key: m.key, several: opened.several, folder, versions: versions(folder), write: writeAllowed(folder) });
      });
      server.middlewares.use("/api/write", (req, res) => {
        const reply = (status: number, body: object) => {
          res.statusCode = status;
          res.setHeader("Content-Type", "application/json; charset=utf-8");
          res.setHeader("Cache-Control", "no-store");
          res.end(JSON.stringify(body));
        };
        if (req.method !== "POST") return reply(405, { message: "POST method expected." });
        const given = req.headers[TOKEN_HEADER];
        if (given !== token) return reply(403, { message: "Refused: session token missing or wrong. Next: reload the rulesketch page." });
        if (!String(req.headers["content-type"] ?? "").startsWith("application/json")) return reply(415, { message: "JSON body expected." });
        let body = "";
        let tooBig = false;
        req.on("data", (c) => {
          body += c;
          if (body.length > 65536) tooBig = true;
        });
        req.on("end", () => {
          if (tooBig) return reply(413, { message: "Request too long." });
          let request: unknown;
          try {
            request = JSON.parse(body);
          } catch {
            return reply(400, { message: "Unreadable JSON." });
          }
          const m = pick((request as { module?: unknown } | null)?.module);
          if (!m) return reply(422, { refused: true, message: "Unknown module: field \"module\" expected." });
          const r = handleWrite(m.folder, request);
          reply(r.status, r.body);
        });
      });
      const watched = new Set<string>();
      const watch = () => opened.modules.forEach((m) => !watched.has(m.folder) && (watched.add(m.folder), server.watcher.add(m.folder)));
      watch();
      const notify = (f: string) => {
        watch();
        for (const m of opened.modules) {
          const rel = relative(m.folder, f);
          if (rel.startsWith("..") || rel.includes("/")) continue;
          if (!/\.(ya?ml|layout\.json)$/.test(rel)) continue;
          server.ws.send({ type: "custom", event: "rulesketch:change", data: { module: m.key, file: rel } });
        }
      };
      server.watcher.on("change", notify);
      server.watcher.on("add", notify);
      server.watcher.on("unlink", notify);
    },
  };
}

/** `folder`: a folder (one project, or a folder of projects re-read on each request), or a fixed list of modules. */
export async function start(folder: string | Opened, o: { port?: number; open?: boolean } = {}): Promise<{ server: ViteDevServer; url: string; port: number; token: string }> {
  let actualPort = o.port ?? 5178;
  const token = randomBytes(24).toString("hex"); // new on each start
  const server = await createServer({
    configFile: false,
    root: join(toolRoot, "app"),
    // one cache per port: two servers started at the same time do not spoil each other's dependencies
    cacheDir: join(toolRoot, "node_modules", ".vite", `rulesketch-${actualPort}`),
    plugins: [react(), tailwindcss(), plugin(typeof folder === "string" ? () => findModules(folder) : () => folder, () => actualPort, token)],
    logLevel: "warn",
    clearScreen: false,
    server: {
      host: "127.0.0.1",
      port: actualPort,
      strictPort: false,
      open: o.open ? "/" : false,
      allowedHosts: true, // checked by guard.ts (stricter: port included, clearer message)
      fs: { strict: true, allow: [join(toolRoot, "app"), join(toolRoot, "src"), join(toolRoot, "node_modules")] },
    },
  });
  await server.listen();
  const addr = server.httpServer?.address();
  if (addr && typeof addr === "object") actualPort = addr.port;
  return { server, url: `http://127.0.0.1:${actualPort}/`, port: actualPort, token };
}
