export function canShareFiles(): boolean {
  const hasShareSheet = typeof navigator.canShare === "function" && typeof navigator.share === "function";
  return hasShareSheet && navigator.canShare({ files: [new File([""], "a.jpg", { type: "image/jpeg" })] });
}
