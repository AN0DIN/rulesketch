import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { request } from "node:http";
import { connect } from "node:net";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import { contentHash, writeAllowed, handleWrite } from "../server/write.ts";
import { checkRequest } from "../server/guard.ts";
import { start } from "../server/server.ts";
import { loadSketch, findSketchFolder } from "../src/format/load.ts";

const get = (port: number, path: string, headers: Record<string, string> = { Host: `127.0.0.1:${port}` }) =>
  new Promise<{ status: number; body: string }>((ok, ko) => {
    const r = request({ host: "127.0.0.1", port, path, headers, setHost: false }, (res) => {
      let body = "";
      res.on("data", (c) => (body += c));
      res.on("end", () => ok({ status: res.statusCode!, body }));
    });
    r.on("error", ko);
    r.end();
  });

describe("guard: rules", () => {
  const P = 5178;
  it("accepts 127.0.0.1, localhost and [::1] with the right port", () => {
    for (const host of [`127.0.0.1:${P}`, `localhost:${P}`, `[::1]:${P}`]) expect(checkRequest({ host }, P)).toBeNull();
    expect(checkRequest({ host: `127.0.0.1:${P}`, origin: `http://127.0.0.1:${P}`, secFetchSite: "same-origin" }, P)).toBeNull();
  });
  it("refuses a foreign Host (DNS rebinding)", () => expect(checkRequest({ host: `evil.example:${P}` }, P)).toMatch(/^Refused: unexpected Host header/));
  it("refuses a Host without the right port", () => expect(checkRequest({ host: "127.0.0.1" }, P)).toMatch(/Host/));
  it("refuses a request without Host", () => expect(checkRequest({}, P)).toMatch(/Host/));
  it("refuses a foreign Origin", () => expect(checkRequest({ host: `127.0.0.1:${P}`, origin: "https://evil.example" }, P)).toMatch(/Origin/));
  it("refuses Origin \"null\" (local page or sandbox)", () => expect(checkRequest({ host: `127.0.0.1:${P}`, origin: "null" }, P)).toMatch(/Origin/));
  it("refuses Sec-Fetch-Site cross-site", () => expect(checkRequest({ host: `127.0.0.1:${P}`, secFetchSite: "cross-site" }, P)).toMatch(/Sec-Fetch-Site/));
  it("each refusal says what to do", () => expect(checkRequest({ host: "x" }, P)).toContain("Next:"));
});

describe("guard: real server", () => {
  let close: () => Promise<void>, port = 0;
  beforeAll(async () => {
    const s = await start(findSketchFolder(join(import.meta.dirname, "fixtures/kitchen-frozen")), { port: 5191 });
    port = s.port;
    close = () => s.server.close();
  }, 30000);
  afterAll(() => close?.());

  const get = (path: string, headers: Record<string, string>) =>
    new Promise<{ status: number; body: string }>((ok, ko) => {
      const r = request({ host: "127.0.0.1", port, path, headers, setHost: false }, (res) => {
        let body = "";
        res.on("data", (c) => (body += c));
        res.on("end", () => ok({ status: res.statusCode!, body }));
      });
      r.on("error", ko);
      r.end();
    });

  it("answers the interface", async () => {
    const r = await get("/api/sketch", { Host: `127.0.0.1:${port}` });
    expect(r.status).toBe(200);
    expect(JSON.parse(r.body).module.module).toBe("Kitchen (frozen test copy)");
  });
  it("refuses a foreign Host (403), page and API alike", async () => {
    for (const path of ["/", "/api/sketch"]) {
      const r = await get(path, { Host: `evil.example:${port}` });
      expect(r.status).toBe(403);
      expect(r.body).toContain("Refused");
    }
  });
  it("refuses a foreign Origin (403)", async () => {
    const r = await get("/api/sketch", { Host: `127.0.0.1:${port}`, Origin: "https://evil.example" });
    expect(r.status).toBe(403);
    expect(r.body).toContain("Origin");
  });
  it("refuses Sec-Fetch-Site cross-site (403)", async () => {
    expect((await get("/api/sketch", { Host: `localhost:${port}`, "Sec-Fetch-Site": "cross-site" })).status).toBe(403);
  });
  it("refuses the live-reload connection (WebSocket) with a foreign Host", async () => {
    const answer = await new Promise<string>((ok) => {
      const s = connect(port, "127.0.0.1", () =>
        s.write(`GET / HTTP/1.1\r\nHost: evil.example:${port}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Protocol: vite-hmr\r\n\r\n`),
      );
      let t = "";
      s.on("data", (c) => (t += c));
      s.on("close", () => ok(t));
      s.on("error", () => ok(t));
    });
    expect(answer).toMatch(/^HTTP\/1\.1 403/);
  });
});

describe("writing: real server on a copy of the example", () => {
  let close: () => Promise<void>, port = 0, token = "", folder = "", tmp = "";
  beforeAll(async () => {
    tmp = mkdtempSync(join(tmpdir(), "rulesketch-"));
    folder = join(tmp, "project", "rulesketch");
    cpSync(join(import.meta.dirname, "fixtures/kitchen-frozen/rulesketch"), folder, { recursive: true });
    // a "planned" section made up in the copy: the test does not depend on the example's progress
    const m = join(folder, "module.yaml");
    writeFileSync(m, readFileSync(m, "utf8").replace(/\n(?=memo:|map:)/, `\n  - { id: Z, title: "Sample", state: planned }\n`));
    const s = await start(folder, { port: 5192 });
    port = s.port;
    token = s.token;
    close = () => s.server.close();
  }, 30000);
  afterAll(async () => {
    await close?.();
    rmSync(tmp, { recursive: true, force: true });
  });

  const send = (body: unknown, headers: Record<string, string> = {}, method = "POST") =>
    new Promise<{ status: number; body: any }>((ok, ko) => {
      const r = request({ host: "127.0.0.1", port, path: "/api/write", method, setHost: false, headers: { Host: `127.0.0.1:${port}`, "Content-Type": "application/json", ...headers } }, (res) => {
        let t = "";
        res.on("data", (c) => (t += c));
        res.on("end", () => ok({ status: res.statusCode!, body: t.startsWith("{") ? JSON.parse(t) : t }));
      });
      r.on("error", ko);
      r.end(JSON.stringify(body));
    });
  const version = (name: string) => contentHash(readFileSync(join(folder, name), "utf8"));
  const remark = () => ({ section: "R", version: version("R.yaml"), action: "comment_add", ref: "R.2", text: "no, it should…" });

  it("the page carries the token", async () => {
    const r = await get(port, "/");
    expect(r.body).toContain(`name="rulesketch-token" content="${token}"`);
  });
  it("refuses without a token, or with a wrong token (403), and writes nothing", async () => {
    const before = readFileSync(join(folder, "R.yaml"), "utf8");
    expect((await send(remark())).status).toBe(403);
    expect((await send(remark(), { "X-Rulesketch-Token": "wrong" })).status).toBe(403);
    expect(readFileSync(join(folder, "R.yaml"), "utf8")).toBe(before);
  });
  it("refuses another origin even with the token (Host/Origin guard)", async () => {
    expect((await send(remark(), { "X-Rulesketch-Token": token, Origin: "https://evil.example" })).status).toBe(403);
    expect((await send(remark(), { "X-Rulesketch-Token": token, Host: `evil.example:${port}` })).status).toBe(403);
  });
  it("refuses a body that is not declared JSON (415)", async () => {
    expect((await send(remark(), { "X-Rulesketch-Token": token, "Content-Type": "text/plain" })).status).toBe(415);
  });
  it("writes a comment in R.yaml, on the right block, without touching the rest", async () => {
    const before = readFileSync(join(folder, "R.yaml"), "utf8");
    const r = await send(remark(), { "X-Rulesketch-Token": token });
    expect(r.status).toBe(200);
    const after = readFileSync(join(folder, "R.yaml"), "utf8");
    const added = after.split("\n").filter((l) => !before.split("\n").includes(l));
    expect(added.filter((l) => l !== "    comments:")).toHaveLength(1);
    expect(added.at(-1)).toMatch(/^      - \{ text: "no, it should…", author: owner, date: "\d{4}-\d\d-\d\d" \}$/);
    const c = loadSketch(folder);
    expect(c.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(c.sections.R.blocks.find((b) => b.id === "R.2")!.comments.at(-1)).toMatchObject({ text: "no, it should…", author: "owner", resolved: false });
  });
  it("file changed on disk since it was read: 409, nothing is overwritten", async () => {
    const old = version("R.yaml");
    const changed = readFileSync(join(folder, "R.yaml"), "utf8") + "# added by the agent\n";
    writeFileSync(join(folder, "R.yaml"), changed);
    const r = await send({ ...remark(), version: old }, { "X-Rulesketch-Token": token });
    expect(r.status).toBe(409);
    expect(r.body.message).toContain("changed on disk");
    expect(readFileSync(join(folder, "R.yaml"), "utf8")).toBe(changed);
  });
  it("text refused by the check: 422 with the reason, nothing is written", async () => {
    const before = readFileSync(join(folder, "R.yaml"), "utf8");
    const r = await send({ section: "R", version: version("R.yaml"), action: "text", ref: "R.2", values: { text: "It says “yes”" } }, { "X-Rulesketch-Token": token });
    expect(r.status).toBe(422);
    expect(r.body.message).toContain("quotes in the text");
    expect(readFileSync(join(folder, "R.yaml"), "utf8")).toBe(before);
  });
  it("refuses module.yaml, an unknown section and a symbolic link", async () => {
    const h = { "X-Rulesketch-Token": token };
    expect((await send({ ...remark(), section: "ZZ" }, h)).status).toBe(422);
    // a section that would name module.yaml as its file
    const m = join(folder, "module.yaml"), mBefore = readFileSync(m, "utf8");
    writeFileSync(m, mBefore.replace(/\n(?=memo:|map:)/, `\n  - { id: Y, title: "Y", state: planned, file: module.yaml }\n`));
    const rm = await send({ section: "Y", version: contentHash(readFileSync(m, "utf8")), action: "comment_add", ref: "Y.1", text: "x" }, h);
    expect(rm.status).toBe(422);
    expect(rm.body.message).toMatch(/refused/);
    writeFileSync(m, mBefore);
    // a symbolic link in place of a section's file
    symlinkSync(join(tmp, "elsewhere.yaml"), join(folder, "Z.yaml"));
    writeFileSync(join(tmp, "elsewhere.yaml"), "x: 1\n");
    const r = await send({ section: "Z", version: contentHash("x: 1\n"), action: "comment_add", ref: "Z.1", text: "x" }, h);
    expect(r.status).toBe(422);
    expect(r.body.message).toMatch(/regular file/);
    expect(readFileSync(join(tmp, "elsewhere.yaml"), "utf8")).toBe("x: 1\n");
    unlinkSync(join(folder, "Z.yaml"));
  });
  it("folder that is not rulesketch/: read only", () => {
    const other = join(tmp, "other");
    mkdirSync(other);
    writeFileSync(join(other, "module.yaml"), "schema: 1\nmodule: M\nsections:\n  - { id: A, title: A, state: written }\n");
    writeFileSync(join(other, "A.yaml"), "section: { id: A, title: A }\nblocks:\n  - id: A.1\n    type: action\n    text: x\n");
    expect(writeAllowed(other).allowed).toBe(false);
    const r = handleWrite(other, { section: "A", version: contentHash(readFileSync(join(other, "A.yaml"), "utf8")), action: "comment_add", ref: "A.1", text: "x" });
    expect(r.status).toBe(422);
    expect(readFileSync(join(other, "A.yaml"), "utf8")).not.toContain("comments");
  });
});
