import { byId } from "../../../../client/dom/find";

const sheet = byId("selfie-sheet", HTMLDialogElement);
const selfie = byId("looking-selfie", HTMLImageElement);

export function clearSelfie(): void {
  selfie.removeAttribute("src");
  sheet.classList.remove("looking");
}

// The address points at the file in this page's memory, so the selfie is shown without being sent anywhere.
export function showSelfie(file: File): void {
  const address = URL.createObjectURL(file);
  const letGo = () => URL.revokeObjectURL(address);
  selfie.addEventListener("load", letGo, { once: true });
  selfie.addEventListener("error", letGo, { once: true });
  selfie.src = address;
  sheet.classList.add("looking");
}
