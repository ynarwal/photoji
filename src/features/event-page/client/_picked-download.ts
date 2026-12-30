type PickedPhoto = { id: string; address: string; saveName: string };

// An iPhone's Home Screen app has no way back from a photo opened at the event's own address, so there one photo stays in a zip.
export function pickedDownload(photos: PickedPhoto[], { token, isIphoneApp }: { token: string; isIphoneApp: boolean }): { href: string; download: string } {
  const [first, ...others] = photos;
  if (first && others.length === 0 && !isIphoneApp) return { href: first.address, download: first.saveName };
  return { href: `/e/${token}/photos.zip?ids=${photos.map((photo) => photo.id).join(",")}`, download: "" };
}
