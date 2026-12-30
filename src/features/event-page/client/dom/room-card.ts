import { byId } from "../../../../client/dom/find";
import { hasRoom, nextCheckMs, parseRoom, roomWords, type Room } from "../_room";

type Queue = { token: string; waiting(): number; carryOn(): void };

async function askForRoom(token: string): Promise<Room | null> {
  try {
    const res = await fetch(`/e/${token}/photos/room`);
    return res.ok ? parseRoom(await res.json()) : null;
  } catch {
    return null;
  }
}

export function setUpRoomCard({ token, waiting, carryOn }: Queue): { check(): Promise<void> } {
  const card = byId("room");
  const words = byId("room-words");
  const upgrade = document.querySelector<HTMLAnchorElement>("#room-upgrade");
  let timer = 0;
  let checksMade = 0;
  let isAsking = false;

  function show(room: Room, message: string): void {
    card.hidden = false;
    if (words.textContent !== message) words.textContent = message;
    if (!upgrade) return;
    upgrade.hidden = room.upgrade === null;
    if (room.upgrade) upgrade.textContent = `${room.upgrade.isMonthly ? "Start the plan" : "Upgrade"} for ${room.upgrade.price}`;
  }

  function finish(): void {
    card.hidden = true;
    checksMade = 0;
  }

  async function check(): Promise<void> {
    clearTimeout(timer);
    if (isAsking) return;
    if (waiting() === 0) return finish();
    isAsking = true;
    const room = await askForRoom(token);
    isAsking = false;
    const message = room && roomWords(room, waiting(), upgrade !== null);
    if (room && message) show(room, message);
    if (room && hasRoom(room)) carryOn();
    if (room && !message) return finish();
    timer = window.setTimeout(() => void check(), nextCheckMs(checksMade));
    checksMade++;
  }

  const checkWhenDone = () => {
    if (waiting() === 0) void check();
  };
  document.addEventListener("photo-uploaded", checkWhenDone);
  document.addEventListener("unsent-removed", checkWhenDone);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && !card.hidden) void check();
  });

  return { check };
}
