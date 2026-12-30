import { countedPhotos } from "../../../core/counted-photos";

export type Room = { left: number | null; upgrade: { price: string; left: number; isMonthly: boolean } | null; notStarted?: string | undefined; fullBecause?: string | undefined };

const QUICK_CHECKS = 60;
const QUICK_CHECK_MS = 10_000;
const SLOW_CHECK_MS = 60_000;

export function parseRoom(value: unknown): Room | null {
  if (typeof value !== "object" || value === null || !("left" in value) || !("upgrade" in value)) return null;
  const { left, upgrade } = value;
  const notStarted = "notStarted" in value ? value.notStarted : undefined;
  const fullBecause = "fullBecause" in value ? value.fullBecause : undefined;
  if (left !== null && typeof left !== "number") return null;
  if (notStarted !== undefined && typeof notStarted !== "string") return null;
  if (fullBecause !== undefined && typeof fullBecause !== "string") return null;
  if (upgrade === null) return { left, upgrade, notStarted, fullBecause };
  if (typeof upgrade !== "object" || !("price" in upgrade) || !("left" in upgrade)) return null;
  const { price, left: leftAfter } = upgrade;
  const isMonthly = "isMonthly" in upgrade && upgrade.isMonthly === true;
  return typeof price === "string" && typeof leftAfter === "number" ? { left, upgrade: { price, left: leftAfter, isMonthly } } : null;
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
  const room = upgrade.left.toLocaleString("en");
  if (toAdd <= upgrade.left) return upgrade.isMonthly ? "Start the plan, and the rest carry on by themselves." : "Upgrade once, and the rest carry on by themselves.";
  return upgrade.isMonthly
    ? `Start the plan, and it has room for ${room} of them. Put the others in another event.`
    : `Upgrade once, and it has room for ${room} of them. Put the others in another event.`;
}

function waitForStart(waiting: number, whyNotStarted: string): string {
  if (waiting === 1) return `1 photo has to wait. ${whyNotStarted} It’s sent once uploading opens and this page is open. If your browser hasn’t kept it by then, add it again.`;
  return `${countedPhotos(waiting)} have to wait. ${whyNotStarted} They’re sent once uploading opens and this page is open. If your browser hasn’t kept them by then, add them again.`;
}

function waitForStorage(waiting: number, fullBecause: string): string {
  const [are, they] = waiting === 1 ? ["is", "it carries"] : ["are", "they carry"];
  return `${countedPhotos(waiting)} ${are} waiting. ${fullBecause} Keep this page open, and ${they} on once there is room.`;
}

export function roomWords(room: Room, toAdd: number, isHost: boolean): string | null {
  if (room.left === null || toAdd <= room.left) return null;
  if (room.notStarted) return waitForStart(toAdd - room.left, room.notStarted);
  if (room.fullBecause) return waitForStorage(toAdd, room.fullBecause);
  return `${situation(room, toAdd)} ${wayOut(room, toAdd, isHost)}`;
}

export function nextCheckMs(checksMade: number): number {
  return checksMade < QUICK_CHECKS ? QUICK_CHECK_MS : SLOW_CHECK_MS;
}
