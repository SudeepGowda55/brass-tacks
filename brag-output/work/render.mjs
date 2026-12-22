// Renders brag.html frame by frame (pure function of time) and pipes PNGs into ffmpeg with the music.
import { chromium } from "playwright";
import { spawn } from "child_process";
import fs from "fs"; import os from "os"; import path from "path";
const TAKE = path.resolve(process.env.TAKE);
const E = JSON.parse(fs.readFileSync(`${TAKE}/events.json`, "utf8"));
const ev = E.events, frames = E.frames.map(([f, ts]) => [`file://${TAKE}/${f}`, ts]);
const at = (pred) => ev.find(pred)?.t;
const span = (a, b, n = 90) => { const fs_ = frames.filter(([, ts]) => ts >= a && ts <= b); const out = []; for (let i = 0; i < n; i++) out.push(fs_[Math.floor((i / n) * fs_.length)]?.[0]); return out.filter(Boolean); };
const ready = at((e) => e.type === "ready");
const buyers = ev.filter((e) => e.type === "audio" && e.kind === "buyer");
const noors = ev.filter((e) => e.type === "audio" && e.kind === "noor");
const resultReply = noors.find((n) => n.t > buyers[3].t);
const n4 = at((e) => e.type === "narr" && e.i === 4), n4e = at((e) => e.type === "narr-end" && e.i === 4);
const n5 = at((e) => e.type === "narr" && e.i === 5), n5e = at((e) => e.type === "narr-end" && e.i === 5);
const FR = {
  1: span(ready + 300, ready + 4500, 90),
  2: span(buyers[3].t - 500, resultReply.t + 4000, 144),
  3: span(n4 + 4200, n4 + 9500, 108),
  4: span(n5 + 200, n5e - 2000, 90),
};
const root = path.join(os.homedir(), "Library/Caches/ms-playwright");
const d = fs.readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort().reverse()[0];
const b = await chromium.launch({ headless: true, executablePath: path.join(root, d, "chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing"), args: ["--allow-file-access-from-files"] });
const p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
await p.goto(`file://${path.resolve("brag.html")}`, { waitUntil: "networkidle" });
await p.evaluate(() => document.fonts.ready);
await p.evaluate((fr) => { window.FRAMES = fr; }, FR);
const DUR = 20.4, FPS = 30, N = Math.round(DUR * FPS);
const ff = spawn("ffmpeg", ["-loglevel", "error", "-y", "-f", "image2pipe", "-framerate", String(FPS), "-i", "-", "-i", "music.wav",
  "-filter_complex", "[1:a]loudnorm=I=-18:TP=-2[a]", "-map", "0:v", "-map", "[a]", "-c:v", "libx264", "-preset", "slow", "-crf", "17", "-pix_fmt", "yuv420p",
  "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", "-shortest", "../brag.mp4"], { stdio: ["pipe", "inherit", "inherit"] });
for (const t of [0.5, 1.9, 3.9, 8.2, 12.6, 15.6, 19.0]) { await p.evaluate((x) => window.render(x), t); await p.screenshot({ path: `still-${t}.png` }); }
for (let i = 0; i < N; i++) {
  await p.evaluate((x) => window.render(x), i / FPS);
  const png = await p.screenshot({ type: "png" });
  if (!ff.stdin.write(png)) await new Promise((r) => ff.stdin.once("drain", r));
}
ff.stdin.end();
await new Promise((r) => ff.on("close", r));
await b.close();
console.log("frames", N, Object.fromEntries(Object.entries(FR).map(([k, v]) => [k, v.length])));
