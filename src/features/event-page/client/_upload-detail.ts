import type { Counts } from "./_upload-status";

export type AfterClosing = "continue" | "by itself" | "stay";

export const DETAIL_FROM = 20;

const ADVICE: Record<AfterClosing, string> = {
  "continue": "If you close this page, open it again and press Continue.",
  "by itself": "If you close this page, the upload carries on when you open it again.",
  "stay": "Keep this page open. If it closes, add the same photos again: the ones already uploaded are skipped.",
};

export function afterClosing(unsent: { id: unknown; isInKeptFolder: boolean }[]): AfterClosing {
  const isAllKept = unsent.every(({ id, isInKeptFolder }) => id !== undefined || isInKeptFolder);
  if (!isAllKept) return "stay";
  return unsent.some(({ isInKeptFolder }) => isInKeptFolder) ? "continue" : "by itself";
}

export function uploadDetail({ total, finished, failed, blocked, waitingForRoom = 0 }: Counts, skipped: number, closing: AfterClosing): { counts: string; advice: string } | null {
  const left = total - finished - failed - blocked + waitingForRoom;
  const isBigUpload = total >= DETAIL_FROM;
  if (left === 0 || !isBigUpload) return null;
  const parts = [`${left.toLocaleString("en")} left`];
  if (skipped > 0) parts.push(`${skipped.toLocaleString("en")} uploaded earlier`);
  const notUploaded = failed + blocked - waitingForRoom;
  if (notUploaded > 0) parts.push(`${notUploaded.toLocaleString("en")} didn’t upload`);
  return { counts: parts.join(", "), advice: ADVICE[closing] };
}
