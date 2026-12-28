import { formKey } from "./drafts";

const keyOf = (form: HTMLFormElement) => form.dataset.item ?? formKey(form);

// A save redraws the rows and forms, so this finds what now stands where the given control was.
export function redrawn(control: HTMLElement): HTMLElement | null {
  if (control.isConnected) return control;
  if (control.dataset.sheet) return document.querySelector<HTMLElement>(`[data-sheet="${control.dataset.sheet}"]`);
  const form = control.closest("form");
  if (!form) return null;
  const drawnAgain = [...document.querySelectorAll("form")].find((candidate) => keyOf(candidate) === keyOf(form));
  if (!drawnAgain) return null;
  const controls = [...drawnAgain.elements];
  // The redrawn form can have fewer controls, and then the last one is the nearest.
  const sameSpot = controls[[...form.elements].indexOf(control)] ?? controls.at(-1);
  return sameSpot instanceof HTMLElement ? sameSpot : null;
}
