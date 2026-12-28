import { randomUUID } from "node:crypto";
import { createServer, request as httpRequest, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { setTimeout as wait } from "node:timers/promises";

export type Photos = "stored by the real server" | "swallowed" | "all known already";
type Tile = { id: string; html: string; thumb: Buffer };

export type StandIn = { url: string; uploadMs: number[]; receivedBytes(): number; close(): void };

// Reads the body no faster than the connection allows, which every upload shares.
function createConnection(megabitsPerSecond: number) {
  const bytesPerMs = (megabitsPerSecond * 1000) / 8;
  let busyUntil = 0;
  return async (req: IncomingMessage): Promise<number> => {
    let bytes = 0;
    for await (const chunk of req) {
      const { length } = chunk as Buffer;
      bytes += length;
      busyUntil = Math.max(busyUntil, performance.now()) + length / bytesPerMs;
      const ahead = busyUntil - performance.now();
      if (ahead > 1) await wait(ahead);
    }
    return bytes;
  };
}

// Sits between the page and the real server and times every upload. Unless the photos go to the real server, it takes them in and answers itself, so only the browser's own speed is left.
export async function startStandIn(target: URL, photos: Photos, tile: Tile, megabitsPerSecond = Infinity): Promise<StandIn> {
  const drain = createConnection(megabitsPerSecond);
  const uploadMs: number[] = [];
  let received = 0;

  function forward(req: IncomingMessage, res: ServerResponse): Promise<void> {
    return new Promise((resolve) => {
      const onward = httpRequest({ host: target.hostname, port: target.port, path: req.url, method: req.method, headers: { ...req.headers, host: target.host } }, (answer) => {
        res.writeHead(answer.statusCode!, answer.headers);
        answer.pipe(res);
        answer.on("end", resolve);
      });
      onward.on("error", () => {
        res.destroy();
        resolve();
      });
      req.pipe(onward);
    });
  }

  async function answer(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const url = new URL(req.url!, target);
    const isUpload = req.method === "POST" && url.pathname.endsWith("/photos");
    const startedAt = performance.now();
    if (photos === "stored by the real server") {
      await forward(req, res);
      if (isUpload) uploadMs.push(performance.now() - startedAt);
      return;
    }
    const json = (status: number, body: unknown) => res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
    if (isUpload) {
      const bytes = await drain(req);
      received += bytes;
      json(201, { id: randomUUID(), pending: false, saveName: "photo.jpg" });
      uploadMs.push(performance.now() - startedAt);
      return;
    }
    if (url.pathname.endsWith("/photos/known")) {
      await drain(req);
      json(200, photos === "all known already" ? { known: true, id: randomUUID(), pending: false, saveName: "photo.jpg" } : { known: false });
      return;
    }
    const wantedTiles = url.searchParams.get("ids");
    if (wantedTiles !== null) {
      const tiles = wantedTiles.split(",").map((id) => tile.html.replaceAll(tile.id, id));
      res.writeHead(200, { "content-type": "text/html" }).end(`<div id="grid">${tiles.join("")}</div>`);
      return;
    }
    if (url.pathname.endsWith("/thumb")) {
      res.writeHead(200, { "content-type": "image/jpeg", "cache-control": "max-age=3600" }).end(tile.thumb);
      return;
    }
    await forward(req, res);
  }

  const server = createServer((req, res) => void answer(req, res).catch(() => res.destroy()));
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const { port } = server.address() as AddressInfo;
  return { url: `http://localhost:${port}`, uploadMs, receivedBytes: () => received, close: () => server.close() };
}
