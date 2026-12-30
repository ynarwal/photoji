import { env } from "cloudflare:test";
import { expect, it } from "vitest";
import { hashToken } from "../src/core/host-session";
import { requestCountingRows } from "./rows-read";

const PHOTOS = 5000;
const GUESTS = 150;
const LIKES_EACH = 40;
const LIKES = GUESTS * LIKES_EACH;

const numbers = (count: number) => `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ${count})`;

async function largeWedding(): Promise<number> {
  const id = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('h@example.com', 'Big day', '2026-06-01', ?, 1) RETURNING id")
    .bind(crypto.randomUUID().replaceAll("-", ""))
    .first<number>("id");
  if (id === null) throw new Error("The event was not added");
  await env.DB.batch([
    env.DB.prepare(`${numbers(PHOTOS)} INSERT INTO photos (id, event_id, guest_name, content_type, created_at, approved) SELECT ?1 || '-' || i, ?1, 'Host', 'image/jpeg', i, 1 FROM n`).bind(id),
    env.DB.prepare(
      `${numbers(LIKES)} INSERT INTO guest_likes (photo_id, guest_id, guest_name, created_at)
        SELECT ?1 || '-' || (1 + (i * 31) % ${PHOTOS}), printf('%08d-0000-4000-8000-000000000000', i % ${GUESTS}), 'Guest', i FROM n WHERE true ON CONFLICT DO NOTHING`,
    ).bind(id),
  ]);
  return id;
}

async function openAsHost(path: string) {
  await env.DB.prepare("INSERT OR IGNORE INTO sessions (token_hash, email, expires_at) VALUES (?, 'h@example.com', ?)").bind(await hashToken("rows-host"), Date.now() + 60_000).run();
  return requestCountingRows(`http://localhost:8787${path}`, { cookie: "session=rows-host" });
}

it("reads an event's likes only for the list, once, and nobody else's likes", async () => {
  const id = await largeWedding();
  const unliked = await largeWedding();
  await largeWedding();

  const share = await openAsHost(`/host/events/${id}`);
  expect(share.body).toContain('id="favourites"');
  expect(share.rowsRead).toBeLessThan(3 * PHOTOS + 500);

  await env.DB.prepare("DELETE FROM guest_likes WHERE photo_id LIKE ? || '-%'").bind(unliked).run();
  const withoutLikes = await openAsHost(`/host/events/${unliked}`);
  expect(withoutLikes.body).toContain('id="favourites"');
  expect(withoutLikes.rowsRead).toBeLessThan(3 * PHOTOS + 500);

  const list = await openAsHost(`/host/events/${id}/favourites`);
  expect(list.body.match(/<li>/g)).toHaveLength(GUESTS);
  expect(list.body).toContain(`${LIKES_EACH} photos`);
  expect(list.rowsRead).toBeLessThan(2 * (PHOTOS + LIKES) + 1000);

  const person = await openAsHost(`/host/events/${id}/favourites/00000007-0000`);
  expect(person.body.match(/<li>/g)).toHaveLength(LIKES_EACH);
  expect(person.rowsRead).toBeLessThan(2 * PHOTOS + LIKES + 1000);
});
