"use client";

import jsQR from "jsqr";
import { useEffect, useRef, useState } from "react";
import { codeFromScan } from "@/lib/ticket-link";

/** The browser's own barcode reader (Chrome, Android). iPhones don't have it: jsQR reads the frames there. */
interface BarcodeDetectorLike {
  detect(source: CanvasImageSource): Promise<{ rawValue: string }[]>;
}
type BarcodeDetectorCtor = new (options: { formats: string[] }) => BarcodeDetectorLike;

/** How often a camera frame is read, and how long the same code seen again counts as the same scan. */
const SCAN_EVERY_MS = 250;
const SAME_CODE_MS = 4000;

export type CameraState = "off" | "starting" | "on" | "blocked";

/**
 * The camera reading QR codes, as the door does it (the browser's reader where there is one, otherwise jsQR), for
 * other screens that collect codes. `onCode` gets each code once (upper case, no spaces); the same code within a few
 * seconds is the camera seeing it twice. Render `<video ref={videoRef}>` and a hidden `<canvas ref={canvasRef}>`.
 */
export function useQrScanner(onCode: (code: string) => void) {
  const [camera, setCamera] = useState<CameraState>("off");
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const lastSeen = useRef<{ code: string; at: number } | null>(null);
  const handler = useRef(onCode);
  useEffect(() => {
    handler.current = onCode;
  }, [onCode]);

  useEffect(() => {
    if (camera !== "on") return;
    const Detector = (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;
    const detector = Detector ? new Detector({ formats: ["qr_code"] }) : null;
    const timer = window.setInterval(async () => {
      const video = videoRef.current;
      if (!video || video.readyState < 2) return;
      let text: string | null = null;
      try {
        if (detector) {
          text = (await detector.detect(video))[0]?.rawValue ?? null;
        } else {
          const canvas = canvasRef.current;
          const context = canvas?.getContext("2d", { willReadFrequently: true });
          if (!canvas || !context) return;
          canvas.width = video.videoWidth;
          canvas.height = video.videoHeight;
          context.drawImage(video, 0, 0);
          text = jsQR(context.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height)?.data ?? null;
        }
      } catch {
        return;
      }
      if (!text) return;
      // A ticket's QR holds a link to its page (older tickets: the code alone). Only the code goes on; others are skipped.
      const code = codeFromScan(text);
      if (!code) return;
      const now = Date.now();
      if (lastSeen.current && lastSeen.current.code === code && now - lastSeen.current.at < SAME_CODE_MS) return;
      lastSeen.current = { code, at: now };
      handler.current(code);
    }, SCAN_EVERY_MS);
    return () => window.clearInterval(timer);
  }, [camera]);

  // Stop the camera when the screen closes.
  useEffect(() => () => streamRef.current?.getTracks().forEach((track) => track.stop()), []);

  async function start() {
    setCamera("starting");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCamera("on");
    } catch {
      setCamera("blocked");
    }
  }

  function stop() {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setCamera("off");
  }

  return { camera, videoRef, canvasRef, start, stop };
}
