import { byId } from "../../../client/dom/find";
import { linkKeyStore } from "../../../client/dom/link-key-store";
import { sealRecord } from "./_face-records";
import { createPrepareQueue, offerText, parseUploaded, progressLine, startsByItself, type PrepareQueue } from "./_prepare-queue";
import { createFaceChecker } from "./dom/face-checker";
import { displayCopy, photosWithoutRecord, saveFaceRecords, type SealedPhoto } from "./dom/face-records-api";

const MOST_COPIES_HELD = 8;

const strip = byId("photo-prep");
const status = byId("photo-prep-status");
const start = byId("photo-prep-start", HTMLButtonElement);
const links = byId("event-links");
const { event = "", token = "", worker = "" } = strip.dataset;
const eventId = Number(event);
const isPhone = matchMedia("(pointer: coarse)").matches;
const justUploaded = new Map<string, Blob>();

let queue: PrepareQueue | null = null;
let offer: string | null = null;

function show(line: string | null): void {
  status.textContent = line ?? offer;
  strip.hidden = line === null && offer === null;
  start.hidden = line !== null || offer === null;
}

function couldNotRead(error: unknown): null {
  console.warn("Couldn’t look for faces in a photo.", error);
  return null;
}

function openQueue(cipher: CryptoKey, keyId: string): PrepareQueue {
  const checker = createFaceChecker(worker);
  return createPrepareQueue<SealedPhoto>({
    getReady: () => checker.useFaces([]),
    async seal(photoId) {
      const copy = justUploaded.get(photoId) ?? (await displayCopy(token, photoId));
      justUploaded.delete(photoId);
      const faces = copy && (await checker.findFaces(copy).catch(couldNotRead));
      return faces && { photoId, record: await sealRecord(cipher, eventId, photoId, faces) };
    },
    save: (records) => saveFaceRecords(eventId, keyId, records),
    onProgress: (progress) => show(progressLine(progress)),
  });
}

async function begin(): Promise<void> {
  const { keyId = "" } = links.dataset;
  const key = keyId === "" ? null : await linkKeyStore(eventId, token).held(keyId);
  const cipher = await key?.cipher();
  if (!cipher || queue) return;
  const opened = openQueue(cipher, keyId);
  queue = opened;
  const waiting = await photosWithoutRecord(eventId);
  if (startsByItself(waiting.length, isPhone)) return opened.add(waiting);
  offer = offerText(waiting.length);
  show(null);
  start.addEventListener("click", () => {
    offer = null;
    show(null);
    void opened.add(waiting);
  }, { once: true });
}

document.addEventListener("photo-uploaded", (e) => {
  const uploaded = e instanceof CustomEvent ? parseUploaded(e.detail) : null;
  if (!uploaded || !queue) return;
  if (uploaded.display && justUploaded.size < MOST_COPIES_HELD) justUploaded.set(uploaded.id, uploaded.display);
  void queue.add([uploaded.id]);
});
const beginAndLog = () => void begin().catch((error: unknown) => console.warn("Couldn’t list the photos to get ready for face search.", error));
document.addEventListener("link-key-ready", beginAndLog);
addEventListener("online", () => void queue?.carryOn());
beginAndLog();
