import { MemoryStore } from "./memory-store.ts";
import { PgStore } from "./pg-store.ts";
import type { Store } from "./types.ts";

const g = globalThis as unknown as { __brassTacksStore?: Store };

/** Postgres when DATABASE_URL is set (Neon on Vercel), otherwise an in-process store for local runs. */
export function getStore(): Store {
  if (!g.__brassTacksStore) {
    const url = process.env.DATABASE_URL ?? process.env.POSTGRES_URL;
    g.__brassTacksStore = url ? new PgStore(url) : new MemoryStore();
  }
  return g.__brassTacksStore;
}
