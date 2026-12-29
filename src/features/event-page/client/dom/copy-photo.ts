export function canCopyPhotos(): boolean {
  const hasClipboard = typeof ClipboardItem === "function" && typeof navigator.clipboard?.write === "function";
  return hasClipboard && (ClipboardItem.supports?.("image/png") ?? true);
}

async function pngOf(url: string): Promise<Blob> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`The photo to copy answered ${response.status}`);
  const image = new Image();
  image.src = URL.createObjectURL(await response.blob());
  try {
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    canvas.getContext("2d")?.drawImage(image, 0, 0);
    const png = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/png"));
    if (!png) throw new Error("The browser couldn't make a PNG of the photo");
    return png;
  } finally {
    URL.revokeObjectURL(image.src);
  }
}

// The clipboard takes the promise, because the tap's permission can run out before the PNG is ready.
export function copyPhoto(url: string): Promise<void> {
  return navigator.clipboard.write([new ClipboardItem({ "image/png": pngOf(url) })]);
}
