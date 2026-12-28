// The "Photos I'm in" tab among the event page's tabs: opening it, the #found link, and leaving it for another tab or a new upload.

import { byId, find } from "../../../../client/dom/find";

export const tab = byId("found-tab", HTMLButtonElement);
const tabsNav = byId("tabs");
const opensFirst = byId("found").dataset.first === "1";
const OWN_HASH = opensFirst ? "" : "#found";
const GALLERY_HASH = opensFirst ? "#all" : "";

export function isTabOpen(): boolean {
  return document.body.classList.contains("found-open");
}

function setHash(hash: string): void {
  history.replaceState(null, "", location.pathname + location.search + hash);
}

export function openTab(): void {
  document.body.classList.add("found-open");
  for (const other of tabsNav.querySelectorAll(".tab")) other.setAttribute("aria-pressed", String(other === tab));
  setHash(OWN_HASH);
}

function closeTab(): void {
  document.body.classList.remove("found-open");
  tab.setAttribute("aria-pressed", "false");
  if (location.hash === OWN_HASH) setHash(GALLERY_HASH);
}

export function openGallery(): void {
  galleryTab().click();
  galleryTab().focus();
}

const galleryTab = () => find(tabsNav, '.tab[data-album=""]', HTMLButtonElement);

if (!isTabOpen()) {
  tab.setAttribute("aria-pressed", "false");
  const isAnotherTabOpen = tabsNav.querySelector('[aria-pressed="true"]') !== null;
  if (!isAnotherTabOpen) galleryTab().setAttribute("aria-pressed", "true");
}

tabsNav.addEventListener("click", (e) => {
  const isOtherTab = e.target instanceof Element && e.target.closest(".tab:not(#found-tab)") !== null;
  if (isOtherTab) closeTab();
});
for (const button of byId("found").querySelectorAll("[data-gallery]")) {
  button.addEventListener("click", openGallery);
}
// A new upload shows in All photos.
document.getElementById("pick")?.addEventListener("change", () => {
  if (isTabOpen()) galleryTab().click();
});
