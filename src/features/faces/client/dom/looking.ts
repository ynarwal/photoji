import { byId } from "../../../../client/dom/find";
import { LOOKING_CSS } from "../../looking-styles";

const sheet = byId("selfie-sheet", HTMLDialogElement);
const selfie = byId("looking-selfie", HTMLImageElement);

// Only this script shows the selfie, so its styles come with it and the page's first paint doesn't wait for them.
const styles = document.createElement("style");
styles.textContent = LOOKING_CSS;
sheet.append(styles);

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
