const GONE = 404;
const STILL_ARRIVING = 409;
const LOCKED = 401;

// The event asked for its password, or for an invited guest, in place of the photo.
export class LockedError extends Error {
  override name = "LockedError";
}

export function photoAnswer({ status, contentType }: { status: number; contentType: string }): "photo" | "missing" | "arriving" | "locked" | "failed" {
  const isDoorPage = status === LOCKED || (status === 200 && contentType.startsWith("text/html"));
  if (isDoorPage) return "locked";
  if (status === GONE) return "missing";
  if (status === STILL_ARRIVING) return "arriving";
  return status === 200 ? "photo" : "failed";
}
