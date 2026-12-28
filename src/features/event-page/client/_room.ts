import { countedPhotos } from "../../../core/counted-photos";

// left is null when the event has no limit. upgrade is what the host could pay for, and the room it brings.
export type Room = { left: number | null; upgrade: { price: string; left: number } | null };

const QUICK_CHECKS = 60;
const QUICK_CHECK_MS = 10_000;
const SLOW_CHECK_MS = 60_000;

export function parseRoom(value: unknown): Room | null {
  if (typeof value !== "object" || value === null || !("left" in value) || !("upgrade" in value)) return null;
  const { left, upgrade } = value;
  if (left !== null && typeof left !== "number") return null;
  if (upgrade === null) return { left, upgrade };
  if (typeof upgrade !== "object" || !("price" in upgrade) || !("left" in upgrade)) return null;
  const { price, left: leftAfter } = upgrade;
  return typeof price === "string" && typeof leftAfter === "number" ? { left, upgrade: { price, left: leftAfter } } : null;
}

export function hasRoom({ left }: Room): boolean {
  return left === null || left > 0;
}

function situation({ left, upgrade }: Room, toAdd: number): string {
  const event = upgrade ? "this free event" : "this event";
  if (left === 0) return `T${event.slice(1)} is full, and ${countedPhotos(toAdd)} ${toAdd === 1 ? "is" : "are"} waiting.`;
  return `${countedPhotos(toAdd)} to add, and ${event} has room for ${left?.toLocaleString("en")}.`;
}

function wayOut({ left, upgrade }: Room, toAdd: number, isHost: boolean): string {
  const isFull = left === 0;
  if (!isHost) return `Keep this page open, and ${isFull ? "they’re" : "the rest are"} sent once the host makes room.`;
  if (!upgrade) return `Put ${isFull ? "them" : "the others"} in another event, or delete photos you don’t need.`;
  if (toAdd <= upgrade.left) return "Upgrade once, and the rest carry on by themselves.";
  return `Upgrade once, and it has room for ${upgrade.left.toLocaleString("en")} of them. Put the others in another event.`;
}

// Null while every photo fits.
export function roomWords(room: Room, toAdd: number, isHost: boolean): string | null {
  if (room.left === null || toAdd <= room.left) return null;
  return `${situation(room, toAdd)} ${wayOut(room, toAdd, isHost)}`;
}

export function nextCheckMs(checksMade: number): number {
  return checksMade < QUICK_CHECKS ? QUICK_CHECK_MS : SLOW_CHECK_MS;
}
