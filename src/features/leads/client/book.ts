import { whileBusy } from "../../../client/dom/busy";
import { byId, closest, find } from "../../../client/dom/find";
import type { LeadRefusal } from "../lead";
import { readAnswer, type BookAnswer } from "./_book";

const sheet = byId("book-sheet", HTMLDialogElement);
const form = byId("book-form", HTMLFormElement);
const sent = byId("book-sent");
const errorLine = byId("book-error");
const sendButton = find(form, "button[type=submit]", HTMLButtonElement);

function clearError(): void {
  errorLine.textContent = "";
  for (const field of form.querySelectorAll("[aria-invalid]")) {
    field.removeAttribute("aria-invalid");
    field.removeAttribute("aria-describedby");
  }
}

function showRefusal({ field, error }: LeadRefusal): void {
  if (field === null) {
    sendButton.before(errorLine);
  } else {
    const input = find(form, `[name=${field}]`);
    input.setAttribute("aria-invalid", "true");
    input.setAttribute("aria-describedby", errorLine.id);
    closest(input, "label").after(errorLine);
    input.focus();
  }
  errorLine.textContent = error;
}

async function send(): Promise<BookAnswer> {
  const response = await fetch(form.action, { method: "POST", body: new FormData(form) }).catch(() => null);
  return readAnswer(response?.status ?? null, await response?.json().catch(() => null));
}

function showSent(): void {
  byId("book-contact").textContent = find(form, "[name=contact]", HTMLInputElement).value.trim();
  form.hidden = true;
  sent.hidden = false;
  sent.focus();
}

function startAgain(): void {
  form.reset();
  form.hidden = false;
  sent.hidden = true;
}

byId("book-open").addEventListener("click", () => {
  if (!sent.hidden) startAgain();
  sheet.showModal();
});

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  clearError();
  const answer = await whileBusy(sendButton, send);
  if (answer.kind === "sent") showSent();
  else showRefusal(answer.refusal);
});
