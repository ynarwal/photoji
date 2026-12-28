import { copyText } from "../../../client/dom/copy-text";
import { byId, find } from "../../../client/dom/find";
import { openSheet } from "../../../client/dom/sheets";
import { showError, showToast } from "../../../client/dom/toast";
import { setUpLinkToggle } from "./dom/link-toggle";
import { setUpQrPng } from "./dom/qr-png";

const qrSheet = byId("qr-sheet", HTMLDialogElement);
find(document, ".print").addEventListener("click", () => print());
setUpQrPng();
byId("show-qr").addEventListener("click", () => openSheet(qrSheet));
setUpLinkToggle();
const copy = find(document, ".copy");
copy.addEventListener("click", async () => {
  if (await copyText(copy.dataset.link ?? "")) showToast("Copied");
  else showError("Couldn’t copy the link.");
});

if (navigator.share) {
  const button = find(document, ".share");
  button.hidden = false;
  button.addEventListener("click", () => {
    const { link, name } = button.dataset;
    if (link === undefined || name === undefined) return;
    navigator.share({ title: name, text: name, url: link }).catch(() => {});
  });
}
