import { expect, it } from "vitest";
import { ConverterMissing, FileGone, type Prepared } from "../src/features/event-page/client/_prepare";
import { createReadyPhotos, isReady, NOT_READY, preparedAtOnce, type Readiness } from "../src/features/event-page/client/_ready-photos";

type Item = Readiness & { name: string; state: string };
type Answer = Readiness["known"];

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const SAVED = { id: "p1", pending: false, saveName: "a.jpg" };

function copiesOf(name: string): Prepared {
  const blob = new Blob([name]);
  return { original: blob, originalName: name, thumb: blob, display: blob, width: 1, height: 1 };
}

function setUp(names: string[], options: { atOnce?: number } = {}) {
  const unsent: Item[] = names.map((name) => ({ name, state: "waiting", ...NOT_READY }));
  const preparing: string[] = [];
  const asked: string[] = [];
  const askedAs: string[] = [];
  const unreadable: string[] = [];
  const copies = new Map<string, { resolve(): void; reject(): void }>();
  const answers = new Map<string, (known: Answer) => void>();
  const phone = { isOnline: true };
  const getNextReady = createReadyPhotos<Item>({
    unsent,
    makeCopies: ({ name }) => {
      preparing.push(name);
      return new Promise((resolve, reject) => copies.set(name, { resolve: () => resolve(copiesOf(name)), reject: () => reject(new Error("broken")) }));
    },
    findKnown: ({ name }, { originalName }) => {
      asked.push(name);
      askedAs.push(originalName);
      return new Promise((resolve) => answers.set(name, resolve));
    },
    onPrepared: () => {},
    onUnreadable: ({ name }) => unreadable.push(name),
    isOnline: () => phone.isOnline,
    onChange: () => getNextReady(),
    ...options,
  });
  const prepared = async (name: string) => {
    copies.get(name)!.resolve();
    await settle();
  };
  const answer = async (name: string, known: Answer) => {
    answers.get(name)!(known);
    await settle();
  };
  return { unsent, preparing, asked, askedAs, unreadable, copies, phone, getNextReady, prepared, answer };
}

it("has a photo ready only once the server says whether the event has it", async () => {
  const queue = setUp(["a"]);
  queue.getNextReady();
  await queue.prepared("a");
  expect(queue.asked).toEqual(["a"]);
  expect(isReady(queue.unsent[0]!)).toBe(false);
  await queue.answer("a", null);
  expect(isReady(queue.unsent[0]!)).toBe(true);
  expect(queue.unsent[0]!.known).toBeNull();
});

it("keeps the photo the event already has", async () => {
  const queue = setUp(["a"]);
  queue.getNextReady();
  await queue.prepared("a");
  await queue.answer("a", SAVED);
  expect(queue.unsent[0]!.known).toEqual(SAVED);
});

it("asks with the name the photo is sent under", async () => {
  const { askedAs, getNextReady, prepared } = setUp(["a.jpg"]);
  getNextReady();
  await prepared("a.jpg");
  expect(askedAs).toEqual(["a.jpg"]);
});

it("asks again when a photo is tried again", async () => {
  const queue = setUp(["a"]);
  queue.getNextReady();
  await queue.prepared("a");
  await queue.answer("a", null);
  Object.assign(queue.unsent[0]!, NOT_READY);
  queue.getNextReady();
  await queue.prepared("a");
  expect(isReady(queue.unsent[0]!)).toBe(false);
  await queue.answer("a", SAVED);
  expect(queue.asked).toEqual(["a", "a"]);
  expect(queue.unsent[0]!.known).toEqual(SAVED);
});

it("asks again once online when the signal went during the check", async () => {
  const queue = setUp(["a"]);
  queue.getNextReady();
  await queue.prepared("a");
  queue.phone.isOnline = false;
  await queue.answer("a", null);
  expect(isReady(queue.unsent[0]!)).toBe(false);
  expect(queue.asked).toEqual(["a"]);
  queue.phone.isOnline = true;
  queue.getNextReady();
  expect(queue.asked).toEqual(["a", "a"]);
});

it("prepares one photo at a time and keeps at most two waiting", async () => {
  const queue = setUp(["a", "b", "c"]);
  queue.getNextReady();
  queue.getNextReady();
  expect(queue.preparing).toEqual(["a"]);
  await queue.prepared("a");
  expect(queue.preparing).toEqual(["a", "b"]);
  await queue.prepared("b");
  expect(queue.preparing).toEqual(["a", "b"]);
  queue.unsent[0]!.state = "uploading";
  queue.getNextReady();
  expect(queue.preparing).toEqual(["a", "b", "c"]);
});

it("asks about only two photos when many come back prepared after a reload", () => {
  const queue = setUp(["a", "b", "c", "d"]);
  for (const item of queue.unsent) item.prepared = copiesOf(item.name);
  queue.getNextReady();
  expect(queue.asked).toEqual(["a", "b"]);
});

it("lets a photo it can't open through, so its error shows", async () => {
  const queue = setUp(["a"]);
  queue.getNextReady();
  queue.copies.get("a")!.reject();
  await settle();
  expect(queue.unreadable).toEqual(["a"]);
  expect(isReady(queue.unsent[0]!)).toBe(true);
  expect(queue.asked).toEqual([]);
});

it("prepares several side by side on a computer, and keeps one more than that waiting", async () => {
  const queue = setUp(["a", "b", "c", "d", "e", "f"], { atOnce: 3 });
  queue.getNextReady();
  queue.getNextReady();
  expect(queue.preparing).toEqual(["a", "b", "c"]);
  await queue.prepared("b");
  expect(queue.preparing).toEqual(["a", "b", "c", "d"]);
  for (const name of ["a", "c", "d"]) await queue.prepared(name);
  expect(queue.preparing).toEqual(["a", "b", "c", "d"]);
  expect(queue.asked).toEqual(["b", "a", "c", "d"]);
  queue.unsent[0]!.state = "uploading";
  queue.getNextReady();
  expect(queue.preparing).toEqual(["a", "b", "c", "d", "e"]);
});

it("makes copies side by side only on a computer, on half its cores and never more than four", () => {
  expect(preparedAtOnce({ cores: 8, hasMouse: false })).toBe(1);
  expect(preparedAtOnce({ cores: 1, hasMouse: true })).toBe(1);
  expect(preparedAtOnce({ cores: 6, hasMouse: true })).toBe(3);
  expect(preparedAtOnce({ cores: 16, hasMouse: true })).toBe(4);
});

it.each([
  [new FileGone(), "file gone"],
  [new ConverterMissing(), "no converter"],
  [new Error("broken"), "unreadable"],
])("tells a photo whose file is gone from one it can't open", async (error, failure) => {
  const item = { name: "a", state: "waiting", ...NOT_READY };
  createReadyPhotos({ unsent: [item], makeCopies: () => Promise.reject(error), findKnown: async () => null, onPrepared: () => {}, onUnreadable: () => {}, isOnline: () => true, onChange: () => {} })();
  await settle();
  expect(item.prepareFailure).toBe(failure);
});
