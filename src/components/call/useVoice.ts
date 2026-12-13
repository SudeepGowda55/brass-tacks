"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Microphone capture with a simple voice-activity end-point: recording stops after ~1.1 s of quiet once speech
 * has been heard, after 15 s, or when stop() is called. Exposes a 0..1 level for the meter.
 */
export function useVoice(onUtterance: (audio: Blob) => void) {
  const [listening, setListening] = useState(false);
  const [level, setLevel] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const rec = useRef<MediaRecorder | null>(null);
  const ctx = useRef<AudioContext | null>(null);
  const raf = useRef(0);
  const cb = useRef(onUtterance);
  cb.current = onUtterance;

  const stop = useCallback(() => {
    if (rec.current && rec.current.state !== "inactive") rec.current.stop();
  }, []);

  const start = useCallback(async () => {
    setError(null);
    try {
      stream.current ??= await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch {
      setError("Microphone blocked. You can type instead.");
      return false;
    }
    const s = stream.current;
    const mime = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"].find((m) => MediaRecorder.isTypeSupported(m)) ?? "";
    const r = new MediaRecorder(s, mime ? { mimeType: mime } : undefined);
    const chunks: Blob[] = [];
    r.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    ctx.current ??= new AudioContext();
    const src = ctx.current.createMediaStreamSource(s);
    const an = ctx.current.createAnalyser();
    an.fftSize = 1024;
    src.connect(an);
    const buf = new Float32Array(an.fftSize);
    let heard = false, quietSince = 0;
    const began = performance.now();
    const tick = () => {
      an.getFloatTimeDomainData(buf);
      let sum = 0;
      for (const v of buf) sum += v * v;
      const rms = Math.sqrt(sum / buf.length);
      setLevel(Math.min(1, rms * 9));
      const now = performance.now();
      if (rms > 0.025) { heard = true; quietSince = 0; } else if (heard && !quietSince) quietSince = now;
      if ((heard && quietSince && now - quietSince > 1100) || now - began > 15000) { r.stop(); return; }
      raf.current = requestAnimationFrame(tick);
    };
    r.onstop = () => {
      cancelAnimationFrame(raf.current);
      src.disconnect();
      setListening(false);
      setLevel(0);
      const blob = new Blob(chunks, { type: r.mimeType || "audio/webm" });
      if (heard && blob.size > 2000) cb.current(blob);
    };
    rec.current = r;
    r.start(250);
    setListening(true);
    raf.current = requestAnimationFrame(tick);
    return true;
  }, []);

  useEffect(() => () => {
    cancelAnimationFrame(raf.current);
    stream.current?.getTracks().forEach((t) => t.stop());
    ctx.current?.close();
  }, []);

  return { start, stop, listening, level, error };
}
