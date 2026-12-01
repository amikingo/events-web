/**
 * Ticket QR links (decided 1 December 2026). Every ticket's QR holds a short link, `{base}/t/{code}`, so a phone camera
 * opens that one pass's page; the 8-character code is still printed under it as the fallback to type at the door.
 *
 * `base` is NEXT_PUBLIC_TICKET_LINK_BASE (for example https://eventra-dev.duckdns.org): one configured address, never the
 * browser's, so paper printed from a laptop doesn't carry localhost. Without it, QRs hold the code alone, as before.
 *
 * The gate and the return scanner read either: `codeFromScan` takes the code out of a recognised link (this base's
 * host, or the site the scanner runs on, with the path /t/{code}) or accepts a plain code; anything else is refused.
 */

/** A ticket code: 8 characters from the code alphabet (no 0, O, 1, I or L). */
const CODE = /^[A-HJKMNP-Z2-9]{8}$/;

const base = (process.env.NEXT_PUBLIC_TICKET_LINK_BASE ?? "").trim().replace(/\/+$/, "");

/** The base the links use, or "" when none is configured. */
export const ticketLinkBase = (): string => base;

/** What a ticket's QR holds: the link to its page, or the code alone when no link base is configured. */
export function ticketQrValue(code: string): string {
  return base ? `${base}/t/${code}` : code;
}

/** The path of a ticket's page on this site (the page a link opens). */
export const ticketPagePath = (code: string) => `/t/${code}`;

/** The hosts whose /t/{code} links count as ours: the configured base, and the site this page runs on. */
function knownHosts(): Set<string> {
  const hosts = new Set<string>();
  try {
    if (base) hosts.add(new URL(base).host.toLowerCase());
  } catch {
    // A malformed setting adds nothing.
  }
  if (typeof window !== "undefined") hosts.add(window.location.host.toLowerCase());
  return hosts;
}

/**
 * The ticket code in what a scanner read or someone typed: a plain code (any case, spaces ignored), or the code in one
 * of our ticket links. Null for anything else (another website, a payment QR, junk).
 */
export function codeFromScan(text: string): string | null {
  const raw = text.trim();
  const plain = raw.replace(/\s+/g, "").toUpperCase();
  if (CODE.test(plain)) return plain;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (!knownHosts().has(url.host.toLowerCase())) return null;
  const match = /^\/t\/([^/]+)\/?$/.exec(url.pathname);
  const code = match?.[1]?.toUpperCase() ?? "";
  return CODE.test(code) ? code : null;
}
