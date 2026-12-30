import { describe, expect, it } from "vitest";
import { hasRoom, nextCheckMs, parseRoom, roomWords, type Room } from "../src/features/event-page/client/_room";
import { studioFullMessage } from "../src/features/plans/limits";

const UPGRADE = { price: "$19", left: 4_800, isMonthly: false };
const PLAN = { price: "$9 a month", left: 4_800, isMonthly: true };
const free = (left: number): Room => ({ left, upgrade: UPGRADE });
const paid = (left: number): Room => ({ left, upgrade: null });

describe("what the page says when an event has no room for every photo", () => {
  it("says nothing while everything fits, or the event has no limit", () => {
    expect(roomWords(free(200), 200, true)).toBeNull();
    expect(roomWords(paid(5_000), 5_000, true)).toBeNull();
    expect(roomWords({ left: null, upgrade: null }, 9_000, true)).toBeNull();
  });

  it("tells a photographer adding 2,000 photos to a free event before it fills up", () => {
    expect(roomWords(free(200), 201, true)).toBe("201 photos to add, and this free event has room for 200. Upgrade once, and the rest carry on by themselves.");
    expect(roomWords(free(200), 2_000, true)).toBe("2,000 photos to add, and this free event has room for 200. Upgrade once, and the rest carry on by themselves.");
    expect(roomWords(free(1), 4_801, true)).toContain("this free event has room for 1. Upgrade once, and it has room for 4,800 of them. Put the others in another event.");
  });

  it("says how many are waiting once it is full", () => {
    expect(roomWords(free(0), 1_800, true)).toBe("This free event is full, and 1,800 photos are waiting. Upgrade once, and the rest carry on by themselves.");
    expect(roomWords(free(0), 1, true)).toContain("This free event is full, and 1 photo is waiting.");
  });

  it("asks for the plan instead of one event's upgrade once the plan is on sale", () => {
    expect(roomWords({ left: 0, upgrade: PLAN }, 1_800, true)).toBe("This free event is full, and 1,800 photos are waiting. Start the plan, and the rest carry on by themselves.");
    expect(roomWords({ left: 1, upgrade: PLAN }, 4_801, true)).toContain("Start the plan, and it has room for 4,800 of them. Put the others in another event.");
  });

  it("offers no upgrade on a paid event", () => {
    expect(roomWords(paid(5_000), 6_000, true)).toBe("6,000 photos to add, and this event has room for 5,000. Put the others in another event, or delete photos you don’t need.");
    expect(roomWords(paid(0), 1_000, true)).toBe("This event is full, and 1,000 photos are waiting. Put them in another event, or delete photos you don’t need.");
  });

  it("asks nothing of a guest", () => {
    expect(roomWords(paid(0), 3, false)).toBe("This event is full, and 3 photos are waiting. Keep this page open, and they’re sent once the host makes room.");
    expect(roomWords(paid(2), 3, false)).toBe("3 photos to add, and this event has room for 2. Keep this page open, and the rest are sent once the host makes room.");
  });
});

describe("what the page says when the plan's storage is full", () => {
  const room: Room = { left: 0, upgrade: null, fullBecause: studioFullMessage(true) };

  it("says how many wait, how to make room, and that they carry on by themselves", () => {
    const why = "Your plan’s 100 GB is full. Delete an event or photos you don’t need to make room, or wait for an event to expire.";
    expect(roomWords(room, 40, true)).toBe(`40 photos are waiting. ${why} Keep this page open, and they carry on once there is room.`);
    expect(roomWords(room, 1, true)).toBe(`1 photo is waiting. ${why} Keep this page open, and it carries on once there is room.`);
    expect(roomWords(room, 0, true)).toBeNull();
  });

  it("reads the server's reason, and nothing else in its place", () => {
    expect(parseRoom(JSON.parse(JSON.stringify(room)))).toEqual(room);
    expect(parseRoom({ ...room, fullBecause: 5 })).toBeNull();
  });
});

describe("what the page says when photos wait for an event to start", () => {
  const notStarted = "This event hasn’t started.";

  it("says how many wait, why, and what happens to them", () => {
    expect(roomWords({ left: 0, upgrade: null, notStarted }, 1_990, true)).toBe("1,990 photos have to wait. This event hasn’t started. They’re sent once uploading opens and this page is open. If your browser hasn’t kept them by then, add them again.");
    expect(roomWords({ left: 0, upgrade: null, notStarted }, 1, false)).toBe("1 photo has to wait. This event hasn’t started. It’s sent once uploading opens and this page is open. If your browser hasn’t kept it by then, add it again.");
  });

  it("counts only the photos that don't fit, and says nothing when they all do", () => {
    expect(roomWords({ left: 4, upgrade: null, notStarted }, 12, true)).toContain("8 photos have to wait.");
    expect(roomWords({ left: 4, upgrade: null, notStarted }, 4, true)).toBeNull();
  });
});

describe("asking for room again", () => {
  it("sends the waiting photos once any fit", () => {
    expect(hasRoom(paid(0))).toBe(false);
    expect(hasRoom(paid(1))).toBe(true);
    expect(hasRoom({ left: null, upgrade: null })).toBe(true);
  });

  it("asks every 10 seconds for 10 minutes, then every minute", () => {
    expect(nextCheckMs(0)).toBe(10_000);
    expect(nextCheckMs(59)).toBe(10_000);
    expect(nextCheckMs(60)).toBe(60_000);
  });

  it("reads only an answer it knows", () => {
    for (const upgrade of [UPGRADE, PLAN]) expect(parseRoom({ left: 3, upgrade })).toEqual({ left: 3, upgrade });
    expect(parseRoom({ left: null, upgrade: null })).toEqual({ left: null, upgrade: null });
    expect(parseRoom({ left: 0, upgrade: null, notStarted: "Not yet." })).toEqual({ left: 0, upgrade: null, notStarted: "Not yet." });
    expect(parseRoom({ left: 0, upgrade: null, notStarted: 5 })).toBeNull();
    for (const wrong of [null, "full", {}, { left: "3", upgrade: null }, { left: 3 }, { left: 3, upgrade: { price: 19, left: 3 } }]) expect(parseRoom(wrong)).toBeNull();
  });
});
