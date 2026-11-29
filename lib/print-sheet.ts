/**
 * Printing tickets on paper (printed batches, or one registered ticket): sizes in millimetres, how many fit on a page,
 * what stops a print, and the print document itself. Tickets always print at their actual size and a ticket is never
 * split across pages. The sums are pure; only `printSheet` touches the page.
 */

export type Mm = { width: number; height: number };

/** The papers staff can pick; `custom` takes a width and height; `ticket` makes each page the size of one ticket. */
export const PAPERS = [
  { value: "A4", label: "A4 (210 × 297 mm)", size: { width: 210, height: 297 } },
  { value: "A5", label: "A5 (148 × 210 mm)", size: { width: 148, height: 210 } },
  { value: "A3", label: "A3 (297 × 420 mm)", size: { width: 297, height: 420 } },
  { value: "Letter", label: "Letter (216 × 279 mm)", size: { width: 215.9, height: 279.4 } },
  { value: "custom", label: "Custom size", size: null },
  { value: "ticket", label: "Ticket-sized pages", size: null },
] as const;
export type PaperChoice = (typeof PAPERS)[number]["value"];

/**
 * How a ticket looks on paper: a full design (the event's own or a ready-made one), the compact stub, a wristband
 * (the ticket type, QR and code inside the band's printable area) or a badge insert for a lanyard holder.
 */
export type Appearance = "artwork" | "stub" | "wristband" | "badge";
export type Orientation = "portrait" | "landscape";
export type Arrangement = "one" | "many";

export interface PrintSettings {
  appearance: Appearance;
  /** The finished ticket: what the guest holds after cutting. */
  ticket: Mm;
  paper: PaperChoice;
  /** Only for `paper: "custom"`. */
  customPaper: Mm;
  orientation: Orientation;
  arrangement: Arrangement;
  /** The edge of the sheet the printer can't reach. */
  marginMm: number;
  cutLines: boolean;
  /** The compact stub in black and white only (thermal receipt printers print no colour). */
  monochrome: boolean;
  /**
   * Wristbands: where the printable area sits on the band (the part left visible once it's fastened), in mm from the
   * band's left end, and how long it is. Its height is the band's width.
   */
  band: { offsetMm: number; lengthMm: number };
  /** Turn each ticket 90° on the page (for printers that feed bands or tickets lengthwise). Same physical size. */
  rotate: boolean;
  /** On sheets: centred within the margin, or placed where a die-cut sheet's template says. */
  placement: "centre" | "template";
  /** A die-cut sheet: where the first ticket's top-left corner is, from the paper's edges, and the gaps between them. */
  template: { leftMm: number; topMm: number; gapXMm: number; gapYMm: number };
}

/** The space one ticket takes on the page: the ticket itself, or turned a quarter for `rotate`. */
export function footprint(settings: Pick<PrintSettings, "ticket" | "rotate">): Mm {
  return settings.rotate ? { width: settings.ticket.height, height: settings.ticket.width } : settings.ticket;
}

export type PresetId = "artwork-a4" | "pocket" | "receipt-80" | "receipt-58" | "wristband" | "badge" | "ticket-page" | "custom";

/** A thermal roll's paper width and the part a printer can print on, in mm. */
export const RECEIPT_ROLLS = { "receipt-80": { roll: 80, printable: 72, length: 100 }, "receipt-58": { roll: 58, printable: 48, length: 90 } } as const;

export const PRESETS: { value: PresetId; label: string; description: string }[] = [
  { value: "artwork-a4", label: "Artwork on A4", description: "The chosen design (the event's own by default), as many as fit on A4, with cut lines." },
  { value: "pocket", label: "Pocket tickets, 90 × 50 mm", description: "A compact stub with the QR beside the details, 10 to an A4 sheet." },
  { value: "receipt-80", label: "Receipt roll, 80 mm", description: "Bus-ticket style on an 80 mm thermal roll: black and white, one ticket per cut." },
  { value: "receipt-58", label: "Receipt roll, 58 mm", description: "The same on a narrow 58 mm thermal roll." },
  { value: "wristband", label: "Wristband", description: "The ticket type, QR and code in the visible part of a band. Set the band and printable area to your stock." },
  { value: "badge", label: "Badge / lanyard", description: "An insert for a badge holder: event, ticket type, the guest's name when shown, QR and code." },
  { value: "ticket-page", label: "One ticket-sized page each", description: "Each page is one ticket in the chosen design: for a PDF, card stock or a ticket printer." },
  { value: "custom", label: "Custom", description: "Choose the look, the finished size, the paper and how they're arranged." },
];

/** Below this the QR may not scan from arm's length: a warning. */
export const QR_WARN_MM = 20;
/** Below this the QR is too small to rely on at the gate: printing is stopped. */
export const QR_MIN_MM = 15;
/** Text smaller than this is hard to read on paper. */
export const TEXT_MIN_MM = 1.6;
/** The smallest finished ticket side we accept, and the largest. */
export const TICKET_MIN_MM = 15;
export const TICKET_MAX_MM = 600;
/** Pixels per millimetre the stub is drawn at (about 300 dpi). */
export const STUB_PX_PER_MM = 12;
/** The smallest text the ready-made designs draw, in their own pixels: the legibility check reads it. */
const DESIGN_SMALL_TEXT_PX = 28;

const round1 = (n: number) => Math.round(n * 10) / 10;

/** The paper's size in the chosen orientation; null for ticket-sized pages. */
export function paperSize(settings: Pick<PrintSettings, "paper" | "customPaper" | "orientation">): Mm | null {
  // Ticket-sized pages: the page is the ticket's footprint (see `layout`).
  if (settings.paper === "ticket") return null;
  const base = settings.paper === "custom" ? settings.customPaper : PAPERS.find((p) => p.value === settings.paper)!.size!;
  const portrait = { width: Math.min(base.width, base.height), height: Math.max(base.width, base.height) };
  return settings.orientation === "portrait" ? portrait : { width: portrait.height, height: portrait.width };
}

/** A picture of `native` proportions fitted inside `box` without cropping (centred): its drawn size and offset. */
export function fitInside(native: { width: number; height: number }, box: Mm): { width: number; height: number; left: number; top: number } {
  const scale = Math.min(box.width / native.width, box.height / native.height);
  const width = native.width * scale;
  const height = native.height * scale;
  return { width, height, left: (box.width - width) / 2, top: (box.height - height) / 2 };
}

export interface SheetLayout {
  /** The page size in mm (the ticket's footprint for ticket-sized pages). */
  page: Mm;
  /** The space each ticket takes (turned when `rotate`). */
  cell: Mm;
  columns: number;
  rows: number;
  perPage: number;
  pages: number;
  /** Where the first ticket's top-left corner is on the page. */
  offset: { left: number; top: number };
  /** From one ticket to the next, across and down (the cell plus any gap). */
  pitch: { x: number; y: number };
  /** Set when the ticket doesn't fit the page, with what to change. */
  problem: string | null;
}

/** How tickets of `ticket` size sit on the paper, at actual size, for `count` tickets. */
export function layout(settings: PrintSettings, count: number): SheetLayout {
  const paper = paperSize(settings);
  // A size being typed (empty, 0, not a number): nothing fits yet, rather than dividing by zero.
  const usableSize = (m: Mm) => Number.isFinite(m.width) && Number.isFinite(m.height) && m.width > 0 && m.height > 0;
  const nothing = (problem: string, page: Mm): SheetLayout => ({
    page,
    cell: settings.ticket,
    columns: 0,
    rows: 0,
    perPage: 0,
    pages: 0,
    offset: { left: 0, top: 0 },
    pitch: { x: 0, y: 0 },
    problem,
  });
  if (!usableSize(settings.ticket) || (paper && !usableSize(paper))) {
    return nothing(usableSize(settings.ticket) ? "Enter the paper's width and height." : "Enter the ticket's width and height.", paper && usableSize(paper) ? paper : { width: 210, height: 297 });
  }
  const cell = footprint(settings);
  const size = `${round1(settings.ticket.width)} × ${round1(settings.ticket.height)} mm`;
  if (!paper) {
    return { page: cell, cell, columns: 1, rows: 1, perPage: 1, pages: Math.max(1, count), offset: { left: 0, top: 0 }, pitch: { x: cell.width, y: cell.height }, problem: null };
  }

  if (settings.placement === "template") {
    // A die-cut sheet: from its first ticket's corner, as many as fit with its gaps, never past the paper's edge.
    const t = settings.template;
    const bad = (n: number) => !Number.isFinite(n) || n < 0;
    if (bad(t.leftMm) || bad(t.topMm) || bad(t.gapXMm) || bad(t.gapYMm)) return nothing("Enter the sheet's offsets and gaps (0 or more mm).", paper);
    const pitch = { x: cell.width + t.gapXMm, y: cell.height + t.gapYMm };
    let columns = Math.floor((paper.width - t.leftMm + t.gapXMm + 0.01) / pitch.x);
    let rows = Math.floor((paper.height - t.topMm + t.gapYMm + 0.01) / pitch.y);
    if (settings.arrangement === "one") {
      columns = Math.min(columns, 1);
      rows = Math.min(rows, 1);
    }
    if (columns < 1 || rows < 1) {
      return nothing(`A ${size} ticket doesn't fit on this paper from that position. Check the sheet's offsets, the orientation and the ticket size.`, paper);
    }
    const perPage = columns * rows;
    return { page: paper, cell, columns, rows, perPage, pages: Math.max(1, Math.ceil(count / perPage)), offset: { left: t.leftMm, top: t.topMm }, pitch, problem: null };
  }

  const margin = Math.max(0, settings.marginMm);
  const usable = { width: paper.width - margin * 2, height: paper.height - margin * 2 };
  const fitsIn = (room: Mm) => ({ columns: Math.floor((room.width + 0.01) / cell.width), rows: Math.floor((room.height + 0.01) / cell.height) });
  let { columns, rows } = fitsIn(usable);
  if (settings.arrangement === "one") {
    columns = Math.min(columns, 1);
    rows = Math.min(rows, 1);
  }
  if (columns < 1 || rows < 1) {
    const t = fitsIn({ width: usable.height, height: usable.width });
    return nothing(
      t.columns >= 1 && t.rows >= 1
        ? `A ${size} ticket doesn't fit this page this way round. Turn the page to ${settings.orientation === "portrait" ? "landscape" : "portrait"}${settings.rotate ? "" : ", or turn each ticket 90°"}.`
        : `A ${size} ticket doesn't fit on this paper. Choose a larger paper, smaller margins or a smaller ticket.`,
      paper,
    );
  }
  const perPage = columns * rows;
  return {
    page: paper,
    cell,
    columns,
    rows,
    perPage,
    pages: Math.max(1, Math.ceil(count / perPage)),
    offset: { left: (paper.width - columns * cell.width) / 2, top: (paper.height - rows * cell.height) / 2 },
    pitch: { x: cell.width, y: cell.height },
    problem: null,
  };
}

/** Where ticket `index` (on its page) goes: its cell's top-left corner, in mm. */
export function cellPosition(sheet: SheetLayout, index: number): { left: number; top: number } {
  const column = index % Math.max(1, sheet.columns);
  const row = Math.floor(index / Math.max(1, sheet.columns));
  return { left: sheet.offset.left + column * sheet.pitch.x, top: sheet.offset.top + row * sheet.pitch.y };
}

/**
 * The ticket inside its cell: upright, or turned a quarter clockwise for `rotate` (so its left end is at the top).
 * Returns the inner box's CSS in mm; the ticket's picture is placed inside that box as if it were upright.
 */
export function ticketBox(settings: Pick<PrintSettings, "ticket" | "rotate">): { left: number; width: number; height: number; transform: string | null } {
  const { width, height } = settings.ticket;
  return settings.rotate ? { left: height, width, height, transform: "rotate(90deg)" } : { left: 0, width, height, transform: null };
}

/** A picture's measures in pixels: its size and its QR's side (from the renderer). */
export interface PictureMeasures {
  width: number;
  height: number;
  qrSide: number;
}

export interface Legibility {
  /** The QR's printed side in mm. */
  qrMm: number;
  /** Things that stop printing. */
  blocking: string[];
  /** Things worth knowing that don't stop printing. */
  warnings: string[];
}

/** How big the QR and text come out at this finished size, and whether that's still usable at the gate. */
export function legibility(settings: Pick<PrintSettings, "appearance" | "ticket">, picture: PictureMeasures): Legibility {
  // A design picture is fitted inside the ticket (never stretched); the paper formats are drawn to its exact size.
  const drawn = settings.appearance === "artwork" ? fitInside(picture, settings.ticket) : { width: settings.ticket.width };
  const mmPerPx = drawn.width / picture.width;
  const qrMm = round1(picture.qrSide * mmPerPx);
  const shortSide = Math.min(settings.ticket.width, settings.ticket.height);
  const smallTextMm =
    settings.appearance === "artwork" ? DESIGN_SMALL_TEXT_PX * mmPerPx : settings.appearance === "wristband" ? settings.ticket.height * 0.15 * 0.55 : shortSide * 0.05;
  const blocking: string[] = [];
  const warnings: string[] = [];
  if (qrMm < QR_MIN_MM) blocking.push(`The QR would print at ${qrMm} mm, too small to scan reliably. Make the ticket larger (at least ${QR_MIN_MM} mm of QR).`);
  else if (qrMm < QR_WARN_MM) warnings.push(`The QR prints at ${qrMm} mm. It scans up close, but a larger ticket scans more easily at the gate.`);
  if (smallTextMm < TEXT_MIN_MM) warnings.push("The smallest text will be hard to read at this size. Make the ticket larger or use the other look.");
  return { qrMm, blocking, warnings };
}

/** Wristbands: the printable area must sit on the band and be long enough for the type, QR and code side by side. */
export function bandProblem(settings: Pick<PrintSettings, "appearance" | "ticket" | "band">): string | null {
  if (settings.appearance !== "wristband") return null;
  const { offsetMm, lengthMm } = settings.band;
  const { width, height } = settings.ticket;
  if (!Number.isFinite(offsetMm) || !Number.isFinite(lengthMm) || offsetMm < 0 || lengthMm <= 0) return "Enter where the printable area starts and how long it is.";
  if (offsetMm + lengthMm > width) return `The printable area runs past the end of the ${round1(width)} mm band. Move it left or make it shorter.`;
  if (lengthMm < height * 3.5) return `A printable area of ${round1(lengthMm)} mm is too short for the ticket type, QR and code on a ${round1(height)} mm band. Make it at least ${Math.ceil(height * 3.5)} mm.`;
  return null;
}

/** The finished size checks: whole millimetres within limits. */
export function ticketSizeProblem(ticket: Mm): string | null {
  const bad = (n: number) => !Number.isFinite(n) || n < TICKET_MIN_MM || n > TICKET_MAX_MM;
  if (bad(ticket.width) || bad(ticket.height)) return `Enter a width and height from ${TICKET_MIN_MM} to ${TICKET_MAX_MM} mm.`;
  return null;
}

/**
 * A preset's settings. `picture` is the design's native size, so the artwork keeps its proportions:
 * - artwork on A4: the largest size that keeps at least a 25 mm QR, packing as many per page as possible;
 * - pocket: the stub at 90 × 50 mm on A4;
 * - ticket-sized pages: the design about 80 mm wide (tall designs) or 190 mm wide (wide designs).
 */
export function presetSettings(preset: Exclude<PresetId, "custom">, picture: PictureMeasures): PrintSettings {
  const ratio = picture.height / picture.width;
  const common = {
    customPaper: { width: 210, height: 297 },
    marginMm: 8,
    cutLines: true,
    monochrome: false,
    band: { offsetMm: 40, lengthMm: 140 },
    rotate: false,
    placement: "centre" as const,
    template: { leftMm: 10, topMm: 10, gapXMm: 0, gapYMm: 5 },
  };
  if (preset === "wristband") {
    // A common 254 × 25 mm (10 × 1 in) band, one per page for a wristband printer; the area clears the closure.
    return { ...common, appearance: "wristband", ticket: { width: 254, height: 25 }, paper: "ticket", orientation: "portrait", arrangement: "one", cutLines: false, marginMm: 0 };
  }
  if (preset === "badge") {
    // A common 76 × 102 mm (3 × 4 in) holder insert, four to an A4 sheet with cut lines.
    return { ...common, appearance: "badge", ticket: { width: 76, height: 102 }, paper: "A4", orientation: "portrait", arrangement: "many" };
  }
  if (preset === "receipt-80" || preset === "receipt-58") {
    // The stub, as wide as the roll prints, one per page: the printer cuts after each page.
    const roll = RECEIPT_ROLLS[preset];
    return { ...common, appearance: "stub", ticket: { width: roll.printable, height: roll.length }, paper: "ticket", orientation: "portrait", arrangement: "one", cutLines: false, marginMm: 0, monochrome: true };
  }
  if (preset === "pocket") {
    return { ...common, appearance: "stub", ticket: { width: 90, height: 50 }, paper: "A4", orientation: "portrait", arrangement: "many" };
  }
  if (preset === "ticket-page") {
    const width = ratio >= 1 ? 80 : 190;
    return { ...common, appearance: "artwork", ticket: { width, height: round1(width * ratio) }, paper: "ticket", orientation: "portrait", arrangement: "one", cutLines: false };
  }
  // Artwork on A4: try 1 to 4 columns in both orientations; keep the arrangement with the most tickets per page whose
  // QR is still at least 25 mm, then the largest of those.
  let best: { settings: PrintSettings; perPage: number; area: number } | null = null;
  for (const orientation of ["portrait", "landscape"] as const) {
    for (let columns = 1; columns <= 4; columns += 1) {
      const paper = orientation === "portrait" ? { width: 210, height: 297 } : { width: 297, height: 210 };
      const usableW = paper.width - 16;
      const usableH = paper.height - 16;
      let width = Math.floor((usableW / columns) * 10) / 10;
      let height = round1(width * ratio);
      if (height > usableH) {
        height = Math.floor(usableH * 10) / 10;
        width = Math.floor((height / ratio) * 10) / 10;
      }
      const settings: PrintSettings = { ...common, appearance: "artwork", ticket: { width, height }, paper: "A4", orientation, arrangement: "many" };
      const perPage = layout(settings, 1).perPage;
      const qrMm = (picture.qrSide * width) / picture.width;
      if (perPage < 1 || qrMm < 25) continue;
      const area = width * height;
      if (!best || perPage > best.perPage || (perPage === best.perPage && area > best.area)) best = { settings, perPage, area };
    }
  }
  return best?.settings ?? { ...common, appearance: "artwork", ticket: { width: 90, height: round1(90 * ratio) }, paper: "A4", orientation: "portrait", arrangement: "many" };
}

/** One ticket ready to place: its picture (an object URL) and that picture's pixel size. */
export interface PlacedTicket {
  url: string;
  width: number;
  height: number;
}

/**
 * Prints the tickets through a hidden frame: pages of the exact size (`@page`), tickets placed in mm at actual size,
 * hairline cut lines on sheets, nothing split across pages. The app around it never prints, and "Save as PDF" keeps
 * the sizes. Resolves once the print dialog has been opened.
 */
export function printSheet(settings: PrintSettings, tickets: PlacedTicket[]): Promise<void> {
  const sheet = layout(settings, tickets.length);
  if (sheet.problem || sheet.perPage < 1) return Promise.reject(new Error(sheet.problem ?? "Nothing fits on the page"));
  const { page, perPage, cell } = sheet;
  const box = ticketBox(settings);
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  Object.assign(frame.style, { position: "fixed", width: "0", height: "0", border: "0", right: "0", bottom: "0" });
  document.body.appendChild(frame);
  const doc = frame.contentDocument!;
  const style = doc.createElement("style");
  // Fixed paper colours: tickets are printed on white paper whatever the app's theme.
  style.textContent = [
    `@page{size:${page.width}mm ${page.height}mm;margin:0}`,
    "html,body{margin:0;padding:0;background:#fff}",
    `.page{position:relative;width:${page.width}mm;height:${page.height}mm;overflow:hidden;break-after:page;page-break-after:always}`,
    ".page:last-child{break-after:auto;page-break-after:auto}",
    `.cell{position:absolute;width:${cell.width}mm;height:${cell.height}mm;box-sizing:border-box;break-inside:avoid}`,
    settings.cutLines && settings.paper !== "ticket" ? ".cell{outline:0.15mm dashed #9a9a9a;outline-offset:0}" : "",
    // The ticket, upright or turned a quarter inside its cell.
    `.ticket{position:absolute;top:0;left:${box.left}mm;width:${box.width}mm;height:${box.height}mm;transform-origin:0 0;${box.transform ? `transform:${box.transform};` : ""}}`,
    ".ticket img{position:absolute;display:block}",
  ].join("");
  doc.head.appendChild(style);

  const images: HTMLImageElement[] = [];
  for (let start = 0; start < tickets.length; start += perPage) {
    const pageEl = doc.createElement("div");
    pageEl.className = "page";
    tickets.slice(start, start + perPage).forEach((ticket, index) => {
      const cellEl = doc.createElement("div");
      cellEl.className = "cell";
      const at = cellPosition(sheet, index);
      cellEl.style.left = `${at.left}mm`;
      cellEl.style.top = `${at.top}mm`;
      const inner = doc.createElement("div");
      inner.className = "ticket";
      const fit = fitInside(ticket, settings.ticket);
      const image = doc.createElement("img");
      image.alt = "";
      image.style.left = `${fit.left}mm`;
      image.style.top = `${fit.top}mm`;
      image.style.width = `${fit.width}mm`;
      image.style.height = `${fit.height}mm`;
      image.src = ticket.url;
      images.push(image);
      inner.appendChild(image);
      cellEl.appendChild(inner);
      pageEl.appendChild(cellEl);
    });
    doc.body.appendChild(pageEl);
  }

  return Promise.all(images.map((image) => (image.complete ? Promise.resolve() : image.decode().catch(() => undefined)))).then(() => {
    frame.contentWindow?.focus();
    frame.contentWindow?.print();
    // Long enough for the print dialog to have read the page.
    window.setTimeout(() => frame.remove(), 60_000);
  });
}
