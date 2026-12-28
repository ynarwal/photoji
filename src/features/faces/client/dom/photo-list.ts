import { byId } from "../../../../client/dom/find";
import { linkKeyStore } from "../../../../client/dom/link-key-store";
import type { ListedPhoto } from "../_face-records";
import { eventFaces } from "./face-records-api";
import { visiblePhotoIds } from "./event-photos";

export type PhotoList = { photos: ListedPhoto[]; cipher: CryptoKey | null; hasKeyId: boolean };
export type PhotoLister = { startEarly(): void; take(): Promise<PhotoList>; forget(): void };

export function createPhotoLister(eventId: number, token: string): PhotoLister {
  const links = byId("event-links");
  let early: Promise<PhotoList> | null = null;

  async function load(): Promise<PhotoList> {
    const { keyId = "" } = links.dataset;
    const hasKeyId = keyId !== "";
    const key = hasKeyId ? await linkKeyStore(eventId, token).held(keyId) : null;
    if (key) return { photos: await eventFaces(token), cipher: await key.cipher(), hasKeyId };
    const ids = await visiblePhotoIds(token);
    return { photos: ids.map((id) => ({ id, record: null })), cipher: null, hasKeyId };
  }

  return {
    startEarly() {
      early ??= load();
      early.catch(() => {});
    },
    take() {
      const started = early;
      early = null;
      return started?.catch(load) ?? load();
    },
    forget() {
      early = null;
    },
  };
}
