import { applyD1Migrations, env, reset } from "cloudflare:test";
import { afterAll, vi } from "vitest";

// Test files share a worker, so each one starts with a newly migrated database, an empty bucket and real globals.
await reset();
await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);

afterAll(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
