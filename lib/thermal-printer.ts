"use client";

/**
 * Mobile (thermal) printers: cheap ESC/POS receipt printers such as the MPT-II, 58 or 80 mm. Adapted from Bora's
 * `src/lib/thermal.ts`, which prints on the same printers. A ticket is drawn on a canvas as wide as the printer's head
 * (384 dots for 58 mm, 576 for 80 mm, at 203 dpi), turned into 1-bit raster ESC/POS, and sent by one of three routes:
 * - Web Bluetooth (BLE), from Chrome or Edge on Android, Windows, macOS or ChromeOS;
 * - Web Serial (a USB cable), from Chrome or Edge on a computer;
 * - the RawBT app on Android, for printers that only speak classic Bluetooth.
 * Nothing is recorded anywhere: printing only reads the tickets' codes, as the print dialog does.
 */

/** Dots across the head, per paper width (203 dpi; 58 mm paper prints 48 mm, 80 mm prints 72 mm). */
export const PAPER_DOTS = { 58: 384, 80: 576 } as const;
export type PaperWidth = keyof typeof PAPER_DOTS;
/** Dots per millimetre at 203 dpi. */
export const DOTS_PER_MM = 8;

/* ---------------- 1-bit picture ---------------- */

/**
 * A picture scaled to `dots` wide and turned pure black and white: a plain threshold for line art (the compact stub,
 * which keeps the QR's edges crisp), or Floyd–Steinberg dithering for designs with photos and colour.
 */
export function toPrinterCanvas(source: CanvasImageSource & { width: number; height: number }, dots: number, dither: boolean): HTMLCanvasElement {
  const width = dots;
  const height = Math.max(1, Math.round((source.height * dots) / source.width));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(source, 0, 0, width, height);
  const img = ctx.getImageData(0, 0, width, height);
  const d = img.data;
  const grey = new Float32Array(width * height);
  for (let i = 0; i < grey.length; i += 1) {
    const alpha = d[i * 4 + 3]! / 255;
    grey[i] = 255 - alpha * (255 - (0.299 * d[i * 4]! + 0.587 * d[i * 4 + 1]! + 0.114 * d[i * 4 + 2]!));
  }
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = y * width + x;
      const old = grey[i]!;
      const value = old < (dither ? 128 : 150) ? 0 : 255;
      grey[i] = value;
      if (!dither) continue;
      const err = old - value;
      if (x + 1 < width) grey[i + 1]! += (err * 7) / 16;
      if (y + 1 < height) {
        if (x > 0) grey[i + width - 1]! += (err * 3) / 16;
        grey[i + width]! += (err * 5) / 16;
        if (x + 1 < width) grey[i + width + 1]! += err / 16;
      }
    }
  }
  for (let i = 0; i < grey.length; i += 1) {
    const v = grey[i]! < 128 ? 0 : 255;
    d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v;
    d[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

/* ---------------- ESC/POS ---------------- */

const ESC = 0x1b;
const GS = 0x1d;

/** A 1-bit canvas as ESC/POS raster (GS v 0) in bands, so small printer buffers keep up; then a feed and a cut. */
export function canvasToEscPos(canvas: HTMLCanvasElement, feedLines = 4): Uint8Array {
  const { width, height } = canvas;
  const px = canvas.getContext("2d")!.getImageData(0, 0, width, height).data;
  const bytesW = Math.ceil(width / 8);
  const parts: number[] = [ESC, 0x40, ESC, 0x61, 0x01]; // initialise, centre
  const BAND = 96;
  for (let top = 0; top < height; top += BAND) {
    const h = Math.min(BAND, height - top);
    parts.push(GS, 0x76, 0x30, 0x00, bytesW & 0xff, bytesW >> 8, h & 0xff, h >> 8);
    for (let yy = top; yy < top + h; yy += 1) {
      for (let bx = 0; bx < bytesW; bx += 1) {
        let b = 0;
        for (let bit = 0; bit < 8; bit += 1) {
          const x = bx * 8 + bit;
          if (x >= width) continue;
          const i = (yy * width + x) * 4;
          if (px[i]! < 128) b |= 0x80 >> bit;
        }
        parts.push(b);
      }
    }
  }
  parts.push(ESC, 0x64, feedLines); // feed, so the ticket clears the tear bar
  parts.push(GS, 0x56, 0x42, 0x00); // cut (printers without a cutter ignore it)
  return Uint8Array.from(parts);
}

/* ---------------- Web Bluetooth (BLE only) ---------------- */

type CharProps = { write: boolean; writeWithoutResponse: boolean };
type Char = { uuid: string; properties: CharProps; writeValueWithoutResponse(d: BufferSource): Promise<void>; writeValueWithResponse(d: BufferSource): Promise<void> };
type Service = { uuid: string; getCharacteristics(): Promise<Char[]> };
type Gatt = { connected: boolean; connect(): Promise<{ getPrimaryServices(): Promise<Service[]> }>; disconnect(): void };
type Device = { id: string; name?: string; gatt?: Gatt; forget?(): Promise<void>; addEventListener(t: string, f: () => void): void };
type BT = {
  requestDevice(o: { acceptAllDevices: boolean; optionalServices: (string | number)[] }): Promise<Device>;
  getDevices?(): Promise<Device[]>;
};

const full = (short: number) => `0000${short.toString(16).padStart(4, "0")}-0000-1000-8000-00805f9b34fb`;

/** Known printer service and write characteristic pairs, best first (MPT-II and most cheap BLE receipt printers). */
const KNOWN: [string, string][] = [
  [full(0x18f0), full(0x2af1)],
  ["e7810a71-73ae-499d-8c15-faa9aef0c3f2", "bef8d6c9-9c21-4c9e-b632-bd58c1009f9f"],
  ["49535343-fe7d-4ae5-8fa9-9fafd205e455", "49535343-8841-43f4-a8d4-ecbe34729bb3"],
  [full(0xff00), full(0xff02)],
  [full(0xffe0), full(0xffe1)],
  [full(0xae30), full(0xae01)],
];
/** Every service must be declared when the printer is chosen, or Chrome hides it (SecurityError). */
const SERVICES: (string | number)[] = [...new Set([...KNOWN.map(([s]) => s), full(0xfee7), full(0xff80), full(0xae00)])];

const bt = () => (typeof navigator !== "undefined" ? (navigator as unknown as { bluetooth?: BT }).bluetooth : undefined);
export const bluetoothSupported = () => Boolean(bt());

const LS_CHUNK = "events.printer.chunk";
const LS_DEVICE = "events.printer.device";
const LS_PAPER = "events.printer.paper";
const store = {
  get: (k: string) => {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set: (k: string, v: string | null) => {
    try {
      if (v === null) localStorage.removeItem(k);
      else localStorage.setItem(k, v);
    } catch {
      // Private browsing: nothing is remembered.
    }
  },
};

let device: Device | null = null;
let channel: Char | null = null;

/** The connected printer's name, or null. */
export const printerName = () => (channel && device?.gatt?.connected ? device.name || "the printer" : null);
/** "Safe mode": 20-byte Bluetooth packets, slow but fine on any link. */
export const safeMode = () => store.get(LS_CHUNK) === "20";
export const setSafeMode = (on: boolean) => store.set(LS_CHUNK, on ? "20" : null);
/** The paper width this browser last used (58 mm unless set). */
export const savedPaper = (): PaperWidth => (store.get(LS_PAPER) === "80" ? 80 : 58);
export const savePaper = (paper: PaperWidth) => store.set(LS_PAPER, String(paper));

async function findChannel(d: Device): Promise<Char> {
  let server = await d.gatt!.connect();
  let services: Service[];
  try {
    services = await server.getPrimaryServices();
  } catch (error) {
    // Right after a fresh choice (or a Forget) macOS can report no services on the first connection, and a printer can
    // still be holding its previous link: wait a moment, reconnect and ask once more.
    if (!(error instanceof Error) || error.name !== "NotFoundError") throw error;
    d.gatt!.disconnect();
    await sleep(1200);
    server = await d.gatt!.connect();
    services = await server.getPrimaryServices();
  }
  const all: { s: string; c: Char }[] = [];
  for (const s of services) for (const c of await s.getCharacteristics()) all.push({ s: s.uuid, c });
  for (const [su, cu] of KNOWN) {
    const hit = all.find((x) => x.s === su && x.c.uuid === cu && (x.c.properties.write || x.c.properties.writeWithoutResponse));
    if (hit) return hit.c;
  }
  const any = all.find((x) => x.c.properties.writeWithoutResponse || x.c.properties.write);
  if (any) return any.c;
  throw new Error("Connected, but this printer has no way to receive prints over Bluetooth Low Energy. Try the RawBT app or a USB cable.");
}

/** A printer chosen before this page load, without the chooser (where Chrome supports it). */
async function rememberedDevice(): Promise<Device | null> {
  const id = store.get(LS_DEVICE);
  const b = bt();
  if (!id || !b?.getDevices) return null;
  try {
    return (await b.getDevices()).find((d) => d.id === id) ?? null;
  } catch {
    return null;
  }
}

async function connect(pick: boolean): Promise<Char> {
  if (!pick && channel && device?.gatt?.connected) return channel;
  const b = bt();
  if (!b) throw new Error("This browser can't use Bluetooth. Use Chrome or Edge on Android or a computer (not iPhone), or the RawBT or USB option.");
  if (pick || !device) {
    device = pick ? null : await rememberedDevice();
    // requestDevice must run during the tap (a user gesture): connect before any slow work.
    if (!device) device = await b.requestDevice({ acceptAllDevices: true, optionalServices: SERVICES });
    device.addEventListener("gattserverdisconnected", () => {
      channel = null;
    });
    store.set(LS_DEVICE, device.id);
  }
  channel = await findChannel(device);
  return channel;
}

// One Bluetooth operation at a time: overlapping prints fail with "GATT operation already in progress".
let queue: Promise<unknown> = Promise.resolve();
const exclusive = <T>(job: () => Promise<T>): Promise<T> => {
  const run = queue.then(job, job);
  queue = run.catch(() => undefined);
  return run;
};

/** Connects (showing Chrome's chooser when needed). Call it first thing in the tap handler. Resolves to the name. */
export const connectPrinter = (pick = false) => exclusive(() => connect(pick)).then(() => printerName());

export async function forgetPrinter(): Promise<void> {
  // Close the link first, so the printer starts advertising again sooner.
  try {
    if (device?.gatt?.connected) device.gatt.disconnect();
  } catch {
    // Already gone.
  }
  try {
    await device?.forget?.();
  } catch {
    // Not supported in this browser.
  }
  device = null;
  channel = null;
  store.set(LS_DEVICE, null);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Sends bytes over Bluetooth in paced packets; falls back to 20-byte packets, and reconnects once if the link drops. */
export function printBluetooth(data: Uint8Array, onProgress?: (share: number) => void): Promise<void> {
  return exclusive(async () => {
    let c = await connect(false);
    let size = safeMode() ? 20 : 180;
    let retried = false;
    for (let i = 0; i < data.length; ) {
      const part = data.slice(i, i + size);
      try {
        if (c.properties.writeWithoutResponse) {
          await c.writeValueWithoutResponse(part);
          await sleep(size > 20 ? 25 : 12);
        } else await c.writeValueWithResponse(part);
        i += part.length;
        onProgress?.(Math.min(1, i / data.length));
      } catch (e) {
        const name = e instanceof Error ? e.name : "";
        if (name === "NotSupportedError" && size > 20) {
          size = 20; // packet too big for this link
          continue;
        }
        if (name === "NetworkError" && !retried) {
          retried = true; // link dropped or busy: reconnect once and carry on
          channel = null;
          await sleep(400);
          c = await connect(false);
          continue;
        }
        throw e;
      }
    }
  });
}

/* ---------------- Web Serial (USB cable, Chrome or Edge on a computer) ---------------- */

export type SerialPortLike = { open(o: { baudRate: number }): Promise<void>; close(): Promise<void>; writable: WritableStream<Uint8Array> | null };
type SerialApi = { requestPort(): Promise<SerialPortLike>; getPorts(): Promise<SerialPortLike[]> };
const serialApi = () => (typeof navigator !== "undefined" ? (navigator as unknown as { serial?: SerialApi }).serial : undefined);
export const serialSupported = () => Boolean(serialApi());

/** Picks the USB port (its chooser also needs the tap, so call it first). */
export async function pickSerialPort(pick = false): Promise<SerialPortLike> {
  const api = serialApi();
  if (!api) throw new Error("USB printing needs Chrome or Edge on a computer.");
  return (!pick && (await api.getPorts())[0]) || api.requestPort();
}

export function printSerial(data: Uint8Array, port: SerialPortLike): Promise<void> {
  return exclusive(async () => {
    await port.open({ baudRate: 9600 });
    try {
      const writer = port.writable!.getWriter();
      for (let i = 0; i < data.length; i += 1024) await writer.write(data.slice(i, i + 1024));
      writer.releaseLock();
      await sleep(300);
    } finally {
      await port.close();
    }
  });
}

/* ---------------- RawBT (Android app: classic Bluetooth or USB OTG) ---------------- */

export const isAndroid = () => typeof navigator !== "undefined" && /Android/i.test(navigator.userAgent);

/** Hands the bytes to the RawBT app (it opens and prints). */
export function printRawBT(data: Uint8Array): void {
  let s = "";
  for (let i = 0; i < data.length; i += 0x8000) s += String.fromCharCode(...data.subarray(i, i + 0x8000));
  window.location.href = `intent:base64,${btoa(s)}#Intent;scheme=rawbt;package=ru.a402d.rawbtprinter;end;`;
}

/** Plain words for the usual Bluetooth and USB errors. */
export function friendlyError(e: unknown): string {
  const name = e instanceof Error ? e.name : "";
  const msg = e instanceof Error ? e.message : String(e);
  if (name === "NotFoundError" && /cancel/i.test(msg)) return "No printer chosen. If the list closed by itself, keep this window in front and try again.";
  if (name === "NotFoundError" && /No port selected/i.test(msg)) return "No USB printer chosen.";
  if (name === "NotFoundError" && /servic/i.test(msg)) {
    return "The printer answered but showed no printing service yet. Turn it off and on, wait a few seconds, then try again.";
  }
  if (name === "NotFoundError") return `The printer couldn't be reached over Bluetooth Low Energy. Turn it off and on and try again; if it keeps failing, try the RawBT app (Android) or a USB cable. (${msg})`;
  if (name === "SecurityError") return "The browser blocked Bluetooth here. Open the site directly in Chrome or Edge, over https.";
  if (name === "NetworkError") return "Lost the printer connection. Make sure it's on and close by, then continue.";
  if (name === "NotSupportedError") return "The printer refused the data. Turn on Safe mode in Printer options and try again.";
  if (name === "InvalidStateError") return "The USB printer is busy or open in another tab.";
  return name ? `${msg} (${name})` : msg;
}
