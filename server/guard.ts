// Guard of the local server: only accept requests coming from the interface itself.
// - Host must be 127.0.0.1, localhost or [::1] with the right port (defence against "DNS rebinding");
// - Origin, if present, must be the interface itself;
// - Sec-Fetch-Site, if present, must be same-origin or none.
// Returns null if the request is accepted, otherwise the refusal message (which says what to do).

export interface RequestHeaders { host?: string; origin?: string; secFetchSite?: string }

const HOSTS = ["127.0.0.1", "localhost", "[::1]"];

export function checkRequest(h: RequestHeaders, port: number): string | null {
  const allowed = HOSTS.map((x) => `${x}:${port}`);
  const open = `Next: open http://127.0.0.1:${port}/ in the browser of this computer.`;
  if (!h.host || !allowed.includes(h.host.toLowerCase()))
    return `Refused: unexpected Host header "${h.host ?? "(missing)"}"; rulesketch only answers on 127.0.0.1, localhost or [::1] on port ${port}. ${open}`;
  if (h.origin !== undefined && !allowed.map((a) => `http://${a}`).includes(h.origin.toLowerCase()))
    return `Refused: request coming from another page (Origin "${h.origin}"). ${open}`;
  if (h.secFetchSite !== undefined && h.secFetchSite !== "same-origin" && h.secFetchSite !== "none")
    return `Refused: request coming from another site (Sec-Fetch-Site "${h.secFetchSite}"). ${open}`;
  return null;
}
