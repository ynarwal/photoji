import { isEventLink, LinkKey } from "./_link-key";
import { claimFaceKey } from "./dom/claim-face-key";
import { byId, find } from "./dom/find";
import { linkKeyStore } from "./dom/link-key-store";
import { qrMarkup } from "../core/qr";

const QR_IMAGE = ":is([role=img], .qr, [data-qr-link]) > svg";

const script = byId("event-links");
const { event = "", token = "", makesKey } = script.dataset;
const store = linkKeyStore(Number(event), token);

async function makeKey(): Promise<LinkKey | null> {
  const made = store.unclaimed() ?? LinkKey.create();
  if (!store.keep(made)) return null;
  const madeId = await made.id();
  const claimedId = await claimFaceKey(Number(event), madeId);
  if (claimedId !== null) script.dataset.keyId = claimedId;
  return claimedId === madeId ? made : null;
}

async function eventKey(): Promise<LinkKey | null> {
  const { keyId = "" } = script.dataset;
  if (keyId !== "") return store.held(keyId);
  return makesKey ? makeKey() : null;
}

function eventLinksIn(name: "link" | "qrLink"): HTMLElement[] {
  const attribute = name === "link" ? "data-link" : "data-qr-link";
  return [...document.querySelectorAll<HTMLElement>(`[${attribute}]`)].filter((element) => isEventLink(element.dataset[name] ?? "", token));
}

function offerQrFile(markup: string): void {
  const url = URL.createObjectURL(new Blob([markup], { type: "image/svg+xml" }));
  const svg = document.querySelector<HTMLAnchorElement>("#download-qr");
  if (svg) svg.href = url;
  const png = document.getElementById("download-qr-png");
  if (png) png.dataset.src = url;
}

function putOnPage(key: LinkKey): void {
  for (const element of eventLinksIn("link")) {
    element.dataset.link = key.addTo(element.dataset.link ?? "");
    if (element.title) element.title = element.dataset.link;
  }
  const photoLinkButton = document.getElementById("copy-link");
  if (photoLinkButton) photoLinkButton.dataset.link = key.addTo(`${location.origin}/e/${token}`);
  for (const element of eventLinksIn("qrLink")) {
    const markup = qrMarkup(key.addTo(element.dataset.qrLink ?? ""));
    find(element, QR_IMAGE, SVGElement).replaceWith(new DOMParser().parseFromString(markup, "image/svg+xml").documentElement);
    delete element.dataset.qrLink;
    if (element.closest("#qr-sheet")) offerQrFile(markup);
  }
}

const missing = document.getElementById("missing-key");

async function showKey(): Promise<void> {
  const key = await eventKey();
  if (missing) missing.hidden = key !== null || script.dataset.keyId === "";
  if (!key) return;
  putOnPage(key);
  script.dataset.ready = "1";
  document.dispatchEvent(new Event("link-key-ready"));
}

function setUpPaste(): void {
  if (!missing) return;
  const pasted = find(missing, "input", HTMLInputElement);
  const status = find(missing, "[role=status]");
  pasted.addEventListener("input", async () => {
    const key = LinkKey.fromLink(pasted.value);
    const isEventKey = key !== null && (await key.id()) === script.dataset.keyId;
    if (!isEventKey) {
      status.textContent = pasted.value.trim() === "" ? "" : "That isn’t this event’s full link. It ends in # and a long code.";
      return;
    }
    status.textContent = store.keep(key) ? "" : "This browser can’t keep the key. Turn off private browsing and try again.";
    pasted.value = "";
    await showKey();
  });
}

const handOutLink = document.querySelectorAll<HTMLElement>("button[data-link], #copy-link, button.print, #download-qr, #download-qr-png");
for (const control of handOutLink) control.inert = true;
setUpPaste();
document.addEventListener("link-key-kept", () => void showKey());
void showKey().finally(() => {
  for (const control of handOutLink) control.inert = false;
});
