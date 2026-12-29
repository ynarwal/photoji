import { find } from "../../../client/dom/find";
import { fillEventName } from "../../../client/dom/event-name-draft";
import { reloadWhenKept } from "../../../client/dom/kept-page";
import { openSheet } from "../../../client/dom/sheets";
import { showToast } from "../../../client/dom/toast";

if (document.cookie.split("; ").includes("event_deleted=1")) {
  document.cookie = "event_deleted=; Path=/host; Max-Age=0";
  showToast("Event deleted.");
}

function setUpNewSheet(newSheet: HTMLDialogElement): void {
  const openNewSheet = () => {
    openSheet(newSheet);
    find(newSheet, "input").focus();
  };
  for (const opener of document.querySelectorAll("a.new-event, a.start")) {
    opener.addEventListener("click", (e) => {
      e.preventDefault();
      openNewSheet();
    });
  }
  if (fillEventName(find(newSheet, "form", HTMLFormElement)) === "new") openNewSheet();
}

const newSheet = document.querySelector<HTMLDialogElement>("#new-sheet");
if (newSheet) setUpNewSheet(newSheet);
reloadWhenKept();
