export type ZipAsk = { ids: string[] | null };

// Which photos a link to the sample's zip asks for, or null when the link goes somewhere else. No ids means every photo.
export function zipAsk(url: URL, token: string): ZipAsk | null {
  if (url.pathname !== `/e/${token}/photos.zip`) return null;
  const ids = url.searchParams.get("ids");
  return { ids: ids === null ? null : ids.split(",") };
}

const EXTENSIONS: Record<string, string> = { "image/svg+xml": "svg" };

export function sampleFileName(guest: string, id: string, contentType: string): string {
  const name = guest.toLowerCase().replace(/[^a-z]+/g, "-");
  return `${name}-${id.slice(-2)}.${EXTENSIONS[contentType] ?? "jpg"}`;
}
