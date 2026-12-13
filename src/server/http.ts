import { NextResponse } from "next/server";
import { getStore } from "./store.ts";

export function clientIp(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for");
  return (fwd?.split(",")[0] ?? req.headers.get("x-real-ip") ?? "local").trim();
}

export function json(data: unknown, status = 200, headers: Record<string, string> = {}) {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "no-store", ...headers } });
}

export const fail = (status: number, error: string, extra: Record<string, unknown> = {}) => json({ error, ...extra }, status);

/** Per-address limits, counted in Postgres so they hold across serverless instances. */
const LIMITS = {
  turn: { perWindow: 40, windowSeconds: 600 },
  stt: { perWindow: 50, windowSeconds: 600 },
  tts: { perWindow: 60, windowSeconds: 600 },
  call: { perWindow: 12, windowSeconds: 3600 },
  write: { perWindow: 120, windowSeconds: 600 },
} as const;

export async function rateLimited(req: Request, bucket: keyof typeof LIMITS): Promise<Response | null> {
  const { perWindow, windowSeconds } = LIMITS[bucket];
  const n = await getStore().hit(`${bucket}:${clientIp(req)}`, windowSeconds);
  if (n <= perWindow) return null;
  return fail(429, `Too many requests. This free demo allows ${perWindow} per ${windowSeconds / 60} minutes.`, { retry_after: windowSeconds });
}
