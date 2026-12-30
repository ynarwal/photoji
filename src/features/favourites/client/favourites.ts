import { copyText } from "../../../client/dom/copy-text";
import { find } from "../../../client/dom/find";
import { showError, showToast } from "../../../client/dom/toast";

const button = document.querySelector<HTMLElement>("#copy-names");
button?.addEventListener("click", async () => {
  const names = find(document, "#names", HTMLTextAreaElement);
  if (await copyText(names.value)) return showToast(button.dataset.copied ?? "Copied");
  names.hidden = false;
  names.focus();
  names.select();
  showError("Couldn’t copy. The file names are selected, so you can copy them yourself.");
});
