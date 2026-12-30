import { describe, expect, it } from "vitest";
import { triedOutMessage } from "../src/core/event-start";
import { heldBack, isWaitingForRoom, whyStopped } from "../src/features/event-page/client/_queue-stop";
import { responseOutcome } from "../src/features/event-page/client/_send-photo";
import { createUploadStatus } from "../src/features/event-page/client/_upload-status";
import { refuseOverLimit } from "../src/features/photo-files/upload";
import { fullEventMessage, studioFullMessage } from "../src/features/plans/limits";

const CHECKS = { recent: { n: 500, eventPhotos: 0, studioBytes: 0 }, album: undefined, copy: undefined };

function queue() {
  return [
    { name: "refused", state: "failed" },
    { name: "on its way", state: "uploading" },
    { name: "next", state: "waiting" },
    { name: "after a drop", state: "retrying" },
    { name: "last", state: "waiting" },
  ];
}

function timesSaid(phrase: RegExp, text: string): number {
  return text.match(new RegExp(phrase.source, "gi"))?.length ?? 0;
}

describe("after a refusal", () => {
  it("stops the photos still waiting when the guest hit the hourly limit", () => {
    expect(heldBack({ limited: true }, queue()).map((p) => p.name)).toEqual(["next", "after a drop", "last"]);
  });

  it("stops the photos still waiting when the event is full", () => {
    expect(heldBack({ full: true }, queue()).map((p) => p.name)).toEqual(["next", "after a drop", "last"]);
  });

  it("stops the photos still waiting when the event hasn't started", () => {
    expect(heldBack({ notStarted: true }, queue()).map((p) => p.name)).toEqual(["next", "after a drop", "last"]);
  });

  it("keeps sending the rest after a dropped connection, a busy server or another refusal", () => {
    expect(heldBack({ limited: false, full: false }, queue())).toEqual([]);
    expect(heldBack({}, queue())).toEqual([]);
  });
});

describe("what the server's refusal means", () => {
  it("reads the server's full-event message as the event being full", async () => {
    for (const onSale of ["event", "plan", "nothing"] as const) {
      const message = fullEventMessage("free", true, onSale);
      expect(responseOutcome(403, message)).toEqual({ kind: "full", message });
    }
    expect(responseOutcome(403, "Enter your name first.").kind).toBe("turned-down");
    for (const isHost of [true, false]) {
      const storage = studioFullMessage(isHost);
      expect(responseOutcome(403, storage)).toEqual({ kind: "full", message: storage });
    }
  });

  it("reads the server's words for an event that hasn't started", () => {
    const event = { event_date: "2031-01-02", end_date: null };
    for (const isHost of [true, false]) {
      const message = triedOutMessage(event, isHost);
      expect(responseOutcome(403, message)).toEqual({ kind: "not-started", message });
    }
  });

  it("says try again at most once for the hourly limit", async () => {
    const refusal = refuseOverLimit(CHECKS)!;
    expect(refusal.status).toBe(429);
    for (const text of [await refusal.text(), "", "This event has had a lot of photos."]) {
      const outcome = responseOutcome(429, text);
      expect(outcome.kind).toBe("limited");
      expect(timesSaid(/try again/, "message" in outcome ? outcome.message : "")).toBe(1);
    }
  });
});

it("shows one line for every photo waiting for room in a full event", () => {
  const button = { hidden: false, textContent: "", type: "", addEventListener() {} };
  const status = { hidden: true, textContent: "", replaceChildren() {} };
  const show = createUploadStatus({ status, announcer: { hidden: true, textContent: "" }, makeRetryButton: () => button, retryAll: () => {} });
  show({ total: 6, finished: 1, failed: 5, blocked: 0, waitingOnLimit: false, waitingForRoom: 5 });
  expect(button.textContent).toBe("5 photos waiting for room, tap to try again");
  show({ total: 2, finished: 1, failed: 1, blocked: 0, waitingOnLimit: false, waitingForRoom: 1 });
  expect(button.textContent).toBe("1 photo waiting for room, tap to try again");
});

it("says why photos weren't added to an event that hasn't started", () => {
  const button = { hidden: false, textContent: "", type: "", addEventListener() {} };
  const status = { hidden: true, textContent: "", replaceChildren() {} };
  const show = createUploadStatus({ status, announcer: { hidden: true, textContent: "" }, makeRetryButton: () => button, retryAll: () => {} });
  const whyNotStarted = "This event hasn’t started.";
  show({ total: 3, finished: 1, failed: 2, blocked: 0, waitingOnLimit: false, whyNotStarted });
  expect(button.textContent).toBe("2 photos waiting until uploading opens, tap to try again");
  show({ total: 1, finished: 0, failed: 1, blocked: 0, waitingOnLimit: false, whyNotStarted });
  expect(button.textContent).toBe("1 photo waiting until uploading opens, tap to try again");
});

describe("why photos stopped", () => {
  const full = { state: "failed", full: true };

  it("counts the photos waiting for room, which only the ones the full event turned away do", () => {
    const unsent = [full, full, { state: "failed", limited: true }, { state: "waiting", full: true }, { state: "uploading" }];
    expect(unsent.filter(isWaitingForRoom)).toEqual([full, full]);
    expect(whyStopped(unsent)).toEqual({ waitingOnLimit: true, waitingForRoom: 2, whyNotStarted: undefined });
  });

  it("counts the photos waiting for an event to start among those waiting for room", () => {
    const early = { state: "failed", notStarted: true, reason: "Starts on Friday." };
    expect([early, { state: "waiting", notStarted: true }].filter(isWaitingForRoom)).toEqual([early]);
    expect(whyStopped([early, early])).toMatchObject({ waitingForRoom: 2 });
  });

  it("gives the reason an event hasn't started, and nothing while nothing has stopped", () => {
    expect(whyStopped([{ state: "failed", notStarted: true, reason: "Starts on Friday." }])).toMatchObject({ whyNotStarted: "Starts on Friday." });
    expect(whyStopped([{ state: "waiting", limited: true, reason: "Later" }])).toEqual({ waitingOnLimit: false, waitingForRoom: 0, whyNotStarted: undefined });
  });
});
