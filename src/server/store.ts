import { MemoryStore } from "./memory-store.ts";
import { PgStore } from "./pg-store.ts";
import type { Store } from "./types.ts";

/** Neon on Vercel sets several names for the same database; take the first one present. */
export function databaseUrl(): string | undefined {
  return process.env.DATABASE_URL || process.env.POSTGRES_URL || process.env.POSTGRES_URL_NON_POOLING;
}

const g = globalThis as unknown as { __brassTacksStore?: Store };

/** Postgres when DATABASE_URL is set (Neon on Vercel), otherwise an in-process store for local runs. */
export function getStore(): Store {
  if (!g.__brassTacksStore) {
    const url = databaseUrl();
    g.__brassTacksStore = url ? new PgStore(url) : new MemoryStore();
  }
  return g.__brassTacksStore;
}
