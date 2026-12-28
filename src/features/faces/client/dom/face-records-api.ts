import { parseEventFaces, parsePhotoIds, type ListedPhoto } from "../_face-records";

export type SealedPhoto = { photoId: string; record: string };

export async function eventFaces(token: string): Promise<ListedPhoto[]> {
  const photos: ListedPhoto[] = [];
  for (let after: string | null = ""; after !== null; ) {
    const response: Response = await fetch(`/e/${token}/face-records${after && `?after=${after}`}`);
    const page = response.ok ? parseEventFaces(await response.json()) : null;
    if (!page) throw new Error(`The event’s face records answered ${response.status}.`);
    photos.push(...page.photos);
    after = page.next;
  }
  return photos;
}

export async function photosWithoutRecord(eventId: number): Promise<string[]> {
  const response = await fetch(`/host/events/${eventId}/face-records`);
  const ids = response.ok ? parsePhotoIds(await response.json()) : null;
  if (!ids) throw new Error(`The photos with no face record answered ${response.status}.`);
  return ids;
}

export async function saveFaceRecords(eventId: number, keyId: string, records: readonly SealedPhoto[]): Promise<void> {
  const response = await fetch(`/host/events/${eventId}/face-records`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ keyId, records }) });
  if (!response.ok) throw new Error(`Saving face records answered ${response.status}.`);
}

export async function displayCopy(token: string, photoId: string): Promise<Blob | null> {
  const response = await fetch(`/e/${token}/photos/${photoId}/display`);
  return response.ok ? response.blob() : null;
}
