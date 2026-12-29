export type Device = { userAgent: string; touchPoints: number };

export function isIphoneOrIpad({ userAgent, touchPoints }: Device): boolean {
  const isIpadAskingForDesktopPages = /Macintosh/.test(userAgent) && touchPoints > 1;
  return /iPhone|iPad|iPod/.test(userAgent) || isIpadAskingForDesktopPages;
}
