import { createEventTiles, type EventTiles } from "../../../../client/dom/event-photos";
import { byId } from "../../../../client/dom/find";
import { linkKeyStore } from "../../../../client/dom/link-key-store";
import type { ListedPhoto } from "../_face-records";
import { eventFaces } from "./face-records-api";

export type PhotoList = { photos: ListedPhoto[]; cipher: CryptoKey | null; hasKeyId: boolean };
export type EventPhotos = { tiles: EventTiles; list: Promise<PhotoList> };
export type PhotoLister = { startEarly(): void; take(): EventPhotos; forget(): void };

export function createPhotoLister(eventId: number, token: string): PhotoLister {
  const links = byId("event-links");
  let early: EventPhotos | null = null;

  async function load(tiles: EventTiles): Promise<PhotoList> {
    const { keyId = "" } = links.dataset;
    const hasKeyId = keyId !== "";
    const key = hasKeyId ? await linkKeyStore(eventId, token).held(keyId) : null;
    if (key) return { photos: await eventFaces(token), cipher: await key.cipher(), hasKeyId };
    const ids = await tiles.everyId();
    return { photos: ids.map((id) => ({ id, record: null })), cipher: null, hasKeyId };
  }

  function start(): EventPhotos {
    const tiles = createEventTiles(token);
    const list = load(tiles);
    list.catch(() => {});
    return { tiles, list };
  }

  return {
    startEarly() {
      early ??= start();
    },
    take() {
      if (!early) return start();
      const { tiles, list } = early;
      early = null;
      return { tiles, list: list.catch(() => load(tiles)) };
    },
    forget() {
      early = null;
    },
  };
}
