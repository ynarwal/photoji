const PHOTO_HASH = "#photo-";

// 600 tiles at once freeze a mid-range phone for longer than any page of 120 does; 300 don’t.
export const LOOKUP_PAGE_SIZE = 300;

export function photoLink(eventUrl: string, photoId: string): string {
  const [page, faceKey] = eventUrl.split("#");
  const rest = faceKey === undefined ? "" : `&${faceKey}`;
  return `${page}${PHOTO_HASH}${photoId}${rest}`;
}

export function linkedPhotoId(hash: string): string | null {
  const [first = ""] = hash.split("&");
  return first.startsWith(PHOTO_HASH) ? first.slice(PHOTO_HASH.length) : null;
}
