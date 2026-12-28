import { env, reset } from "cloudflare:test";

async function storedNames(): Promise<string[]> {
  const [tables, files] = await Promise.all([
    env.DB.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all<{ name: string }>(),
    env.PHOTOS.list({ limit: 5 }),
  ]);
  return [...tables.results.map(({ name }) => name), ...files.objects.map(({ key }) => key)];
}

export async function cleanStorage(): Promise<void> {
  await storedNames();
  await reset();
  const leftovers = await storedNames();
  if (leftovers.length > 0) throw new Error(`Storage still holds what an earlier test file left: ${leftovers.join(", ")}`);
}
