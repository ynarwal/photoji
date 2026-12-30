import { fillEventName } from "../../../client/dom/event-name-draft";
import { openForRefusedField } from "./dom/more-options";

const form = document.querySelector<HTMLFormElement>("form.card");
if (form) {
  fillEventName(form);
  openForRefusedField(form);
}
