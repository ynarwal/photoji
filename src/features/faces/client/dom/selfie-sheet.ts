import { byId } from "../../../../client/dom/find";
import { openGallery } from "./found-tab";
import { clearSelfie, showSelfie } from "./looking";

const NO_SELFIE = "No selfie yet. If the camera won’t open, a picture of you works too.";

const sheet = byId("selfie-sheet", HTMLDialogElement);
const status = byId("selfie-status");
const takeSelfie = byId("selfie-take", HTMLButtonElement);
const choosePicture = byId("selfie-choose", HTMLButtonElement);
const selfieInput = byId("selfie-input", HTMLInputElement);
const pictureInput = byId("selfie-picture", HTMLInputElement);

type SheetEvents = { onAsk(): void; onPicture(file: File): Promise<void>; onLeft(): void };

function allowSelfie(isAllowed: boolean): void {
  takeSelfie.disabled = !isAllowed;
  choosePicture.disabled = !isAllowed;
}

export function openSelfieSheet(): void {
  saySelfie("");
  allowSelfie(true);
  sheet.showModal();
}

export function closeSelfieSheet(): void {
  sheet.close();
}

export function isSelfieSheetOpen(): boolean {
  return sheet.open;
}

export function saySelfie(words: string): void {
  status.textContent = words;
}

export function refuseSelfie(words: string): void {
  clearSelfie();
  saySelfie(words);
}

export function openCamera(): void {
  takeSelfie.click();
}

function afterSheetStepsBack(work: () => void): void {
  addEventListener("popstate", work, { once: true });
}

export function setUpSelfieSheet({ onAsk, onPicture, onLeft }: SheetEvents): void {
  for (const [button, input] of [[takeSelfie, selfieInput], [choosePicture, pictureInput]] as const) {
    button.addEventListener("click", () => {
      saySelfie("");
      onAsk();
      input.click();
    });
    input.addEventListener("cancel", () => saySelfie(NO_SELFIE));
    input.addEventListener("change", async () => {
      const file = input.files?.[0];
      if (!file) return;
      allowSelfie(false);
      showSelfie(file);
      await onPicture(file);
      input.value = "";
      allowSelfie(true);
    });
  }
  document.getElementById("selfie-gallery")?.addEventListener("click", () => {
    afterSheetStepsBack(openGallery);
    sheet.close();
  });
  sheet.addEventListener("close", () => {
    clearSelfie();
    const isReadingSelfie = takeSelfie.disabled;
    if (!isReadingSelfie) onLeft();
  });
}
