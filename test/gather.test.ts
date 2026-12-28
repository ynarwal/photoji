import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createGatherer } from "../src/features/event-page/client/_gather";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

function setUp(most = 50) {
  const requests: string[][] = [];
  const get = createGatherer(async (ids) => {
    requests.push(ids);
    if (ids.includes("broken")) throw new Error("no answer");
    return new Set(ids);
  }, { gapMs: 500, most });
  return { requests, get };
}

it("asks for a lone photo at once", async () => {
  const { requests, get } = setUp();
  expect(await get("a")).toEqual(new Set(["a"]));
  expect(requests).toEqual([["a"]]);
});

it("puts the tiles of a 2,000-photo folder into a few requests", async () => {
  const { requests, get } = setUp();
  const answers = Array.from({ length: 2000 }, (_, i) => get(`photo-${i}`));
  await vi.runAllTimersAsync();
  await Promise.all(answers);
  expect(requests).toHaveLength(41);
  expect(new Set(requests.flat()).size).toBe(2000);
});

it("asks at once again after a quiet moment", async () => {
  const { requests, get } = setUp();
  void get("a");
  await vi.advanceTimersByTimeAsync(500);
  void get("b");
  expect(requests).toEqual([["a"], ["b"]]);
});

it("tells everyone waiting when their request fails, and goes on with the next", async () => {
  const { get } = setUp(1);
  const broken = expect(get("broken")).rejects.toThrow("no answer");
  const next = get("b");
  await vi.advanceTimersByTimeAsync(500);
  await broken;
  expect(await next).toEqual(new Set(["b"]));
});
