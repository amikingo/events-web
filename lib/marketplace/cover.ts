import type { CoverPattern } from "../../types/marketplace";

/** An event's generated artwork and category id: used by the catalog and by the ticket page, so both draw the same art. */

const PATTERNS: CoverPattern[] = ["rings", "grid", "arcs", "dots", "waves", "stripes", "burst", "blocks"];

/** A stable pick, so an event keeps the same artwork on every visit. */
function hash(text: string): number {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) >>> 0;
  return h;
}

export const slugify = (text: string): string =>
  text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

/** An event's generated artwork, picked from its `<organization>/<event>` key: the same on every page and visit. */
export const coverPatternFor = (key: string): CoverPattern => PATTERNS[hash(key) % PATTERNS.length]!;

/** The category id an event's artwork and links use; "events" when it has none. */
export const categoryIdFor = (category: string | null | undefined): string => slugify(category?.trim() || "Events") || "events";
