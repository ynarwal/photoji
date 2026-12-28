import { KEY_FROM_LINK_PREFIX } from "../../core/face-key";
import { LinkKey } from "../_link-key";
import { readStored } from "../_stored";

export type LinkKeyStore = {
  held(keyId: string): Promise<LinkKey | null>;
  unclaimed(): LinkKey | null;
  keep(key: LinkKey): boolean;
};

export function linkKeyStore(eventId: number, token: string): LinkKeyStore {
  const ofEvent = `face-key-${eventId}`;
  const fromLink = `${KEY_FROM_LINK_PREFIX}${token}`;
  const read = (name: string) => LinkKey.read(readStored(() => localStorage, name));

  const keep = (key: LinkKey) => {
    try {
      localStorage.setItem(ofEvent, key.toStore());
      localStorage.removeItem(fromLink);
      return true;
    } catch {
      return false;
    }
  };

  return {
    keep,
    unclaimed: () => read(ofEvent),
    async held(keyId) {
      const own = read(ofEvent);
      if (own && (await own.id()) === keyId) return own;
      const linked = read(fromLink);
      if (!linked || (await linked.id()) !== keyId) return null;
      keep(linked);
      return linked;
    },
  };
}
