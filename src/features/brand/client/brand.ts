import { byId, find } from "../../../client/dom/find";
import { colourNote, parseBusinessName, parseColour, parseWebsite, PLAIN_COLOUR } from "../../../core/brand";
import { MODES, previewStyle } from "../preview";
import { redrawLogo } from "./dom/redraw-logo";

const form = byId("brand-form", HTMLFormElement);
const nameField = byId("name", HTMLInputElement);
const websiteField = byId("website", HTMLInputElement);
const colourField = byId("colour", HTMLInputElement);
const colourClear = byId("colour-clear", HTMLButtonElement);
const logoPicker = byId("logo-pick", HTMLInputElement);
const logoFile = find(form, '[name="logo"]', HTMLInputElement);
const cardFile = find(form, '[name="card"]', HTMLInputElement);
const removeLogo = document.querySelector<HTMLInputElement>("#logo-remove");
const logoNow = byId("logo-now", HTMLImageElement);
const saveButton = byId("brand-save", HTMLButtonElement);
const savedLogoUrl = logoNow.getAttribute("src");

let newLogoUrl: string | null = null;
let picks = 0;

function showError(field: HTMLInputElement, lineId: string, error: string | null): void {
  const line = byId(lineId);
  line.textContent = error ?? "";
  line.hidden = error === null;
  if (error === null) field.removeAttribute("aria-invalid");
  else field.setAttribute("aria-invalid", "true");
}

function pickedColour(): string | null {
  const colour = parseColour(colourField.value);
  return colour.ok ? colour.value : null;
}

function shownWebsite(): string {
  const website = parseWebsite(websiteField.value);
  return website.ok ? (website.value?.host ?? "") : "";
}

function showPreview(): void {
  const colour = pickedColour();
  const logoUrl = removeLogo?.checked ? null : (newLogoUrl ?? savedLogoUrl);
  for (const mode of MODES) {
    const preview = find(document, `.preview[data-mode="${mode}"]`);
    find(preview, ".screen").style.cssText = previewStyle(colour, mode);
    find(preview, ".shown-name").textContent = nameField.value.trim() || "Your name";
    find(preview, ".shown-website").textContent = shownWebsite();
    showLogo(find(preview, ".top img", HTMLImageElement), logoUrl);
  }
  showLogo(logoNow, logoUrl);
  const note = byId("colour-note");
  const words = colourNote(colour);
  if (note.textContent !== words) note.textContent = words;
  colourClear.hidden = colour === null;
}

function showLogo(image: HTMLImageElement, url: string | null): void {
  image.hidden = url === null;
  if (url !== null && image.getAttribute("src") !== url) image.src = url;
}

function putFile(input: HTMLInputElement, file: File | null): void {
  const files = new DataTransfer();
  if (file) files.items.add(file);
  input.files = files.files;
}

function useLogo(files: { logo: File; card: File } | null): void {
  if (newLogoUrl !== null) URL.revokeObjectURL(newLogoUrl);
  newLogoUrl = files ? URL.createObjectURL(files.logo) : null;
  putFile(logoFile, files?.logo ?? null);
  putFile(cardFile, files?.card ?? null);
  if (files && removeLogo) removeLogo.checked = false;
  showPreview();
}

async function takeLogo(): Promise<void> {
  const pick = ++picks;
  const [picked] = logoPicker.files ?? [];
  showError(logoPicker, "logo-error", null);
  if (!picked) return useLogo(null);
  saveButton.disabled = true;
  const redrawn = await redrawLogo(picked).catch(() => ({ ok: false, error: "That picture didn’t work. Try another." }) as const);
  if (pick !== picks) return;
  saveButton.disabled = false;
  useLogo(redrawn.ok ? redrawn.files : null);
  if (redrawn.ok) return;
  logoPicker.value = "";
  showError(logoPicker, "logo-error", redrawn.error);
}

function firstProblem(): HTMLInputElement | null {
  const name = parseBusinessName(nameField.value);
  const website = parseWebsite(websiteField.value);
  showError(nameField, "name-error", name.ok ? null : name.error);
  showError(websiteField, "website-error", website.ok ? null : website.error);
  if (!name.ok) return nameField;
  return website.ok ? null : websiteField;
}

form.noValidate = true;
form.addEventListener("input", showPreview);
form.addEventListener("submit", (event) => {
  const problem = firstProblem();
  if (!problem) return;
  event.preventDefault();
  problem.focus();
});
logoPicker.addEventListener("change", () => void takeLogo());
removeLogo?.addEventListener("change", () => {
  if (!removeLogo.checked) return showPreview();
  picks++;
  saveButton.disabled = false;
  logoPicker.value = "";
  useLogo(null);
});
colourClear.addEventListener("click", () => {
  colourField.value = PLAIN_COLOUR;
  showPreview();
  colourField.focus();
});

logoPicker.disabled = false;
showPreview();
