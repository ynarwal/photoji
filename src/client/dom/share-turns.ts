import { mapFewAtATime } from "../_few-at-a-time";
import { afterShareFailed, heldFor, type HeldFiles } from "../_share-selection";
import { countLeftOut, fetchingLabel, leftOutText, nextTurn, readyLabel, sharedName, shareTurnLabel, type NoCopy } from "../_share-turns";
import { refocusAfterBusy, whileBusy } from "./busy";
import { fetchCopy, type Copy, type Wanted } from "./fetch-copy";
import { hideToast, showError, showToast } from "./toast";

const FETCHES_AT_ONCE = 3;

export type KeptPhoto = { id: string; saveName: string };
export type ShareTurns = { label(photos: readonly KeptPhoto[]): void; startAgain(): void };

type Turns<P extends KeptPhoto> = {
  button: HTMLButtonElement;
  verb: string;
  wanted: Wanted;
  cantShare: string;
  photoUrl(photo: P): string;
  photos(): Promise<readonly P[]>;
};

export const nameOf = ({ saveName }: KeptPhoto, { response }: Copy) => sharedName(saveName, response.headers.get("content-type") ?? "");

export function sayLeftOut(copies: readonly (Copy | NoCopy)[]): void {
  const words = leftOutText(countLeftOut(copies));
  if (words !== "") showToast(words);
}

// A share sheet takes ten photos at most, so each tap hands over the next ten.
export function createShareTurns<P extends KeptPhoto>({ button, verb, wanted, cantShare, photoUrl, photos }: Turns<P>): ShareTurns {
  const handedOver = new Set<string>();
  let heldFiles: HeldFiles<File> | null = null;

  function label(shown: readonly KeptPhoto[]): void {
    const turn = nextTurn(shown.map(({ id }) => id), handedOver);
    heldFiles = heldFor(heldFiles, turn.ids);
    if (!button.disabled) button.textContent = heldFiles ? readyLabel(verb, heldFiles.files.length) : shareTurnLabel(verb, turn);
  }

  async function filesOf(turn: readonly P[]): Promise<File[]> {
    let fetched = 0;
    button.textContent = fetchingLabel(fetched, turn.length);
    const copies: (Copy | NoCopy)[] = [];
    const files = await mapFewAtATime([...turn], FETCHES_AT_ONCE, async (photo) => {
      const copy = await fetchCopy(photoUrl(photo), wanted);
      const file = typeof copy === "string" ? null : new File([await copy.response.blob()], nameOf(photo, copy), { type: copy.response.headers.get("content-type") ?? "" });
      copies.push(copy);
      button.textContent = fetchingLabel(++fetched, turn.length);
      return file;
    });
    sayLeftOut(copies);
    return files.filter((file) => file !== null);
  }

  function finishTurn(ids: readonly string[]): void {
    heldFiles = null;
    const isStartingAgain = ids.some((id) => handedOver.has(id));
    if (isStartingAgain) handedOver.clear();
    for (const id of ids) handedOver.add(id);
  }

  async function shareTurn(): Promise<void> {
    const shown = await photos();
    const { ids } = nextTurn(shown.map(({ id }) => id), handedOver);
    const held = heldFor(heldFiles, ids);
    const files = held?.files ?? (await filesOf(shown.filter(({ id }) => ids.includes(id))));
    if (files.length === 0) return finishTurn(ids);
    heldFiles = { ids, files };
    try {
      await navigator.share({ files });
    } catch (error) {
      const failure = afterShareFailed(error);
      const wasRefusedOnAFreshTap = failure === "needs-new-tap" && held !== null;
      if (failure === "failed" || wasRefusedOnAFreshTap) throw error;
      return;
    }
    finishTurn(ids);
    hideToast(cantShare);
  }

  button.addEventListener("click", async () => {
    try {
      await whileBusy(button, shareTurn);
    } catch (error) {
      console.error("The photos couldn't be shared", error);
      heldFiles = null;
      showError(cantShare);
    }
    await photos().then(label, () => {});
    refocusAfterBusy(button);
  });

  return {
    label,
    startAgain() {
      handedOver.clear();
      heldFiles = null;
    },
  };
}
