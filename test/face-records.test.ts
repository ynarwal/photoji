import { describe, expect, it } from "vitest";
import { MATCH_SCORE, selfieScore, similarity, toUnitLength } from "../src/features/faces/client/_matcher";
import { isFound } from "../src/features/faces/client/_photos-im-in";
import { MOST_FACES, openRecord, parseEventFaces, parsePhotoIds, scoreRecords, sealRecord } from "../src/features/faces/client/_face-records";
import { LinkKey } from "../src/client/_link-key";

const EVENT = 7;
const PHOTO = "11111111-0000-0000-0000-000000000001";
const OTHER_PHOTO = "11111111-0000-0000-0000-000000000002";
const SIZE = 128;

function numbers(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state / 2147483648 - 0.5;
  };
}

const face = (seed: number) => toUnitLength(Float32Array.from({ length: SIZE }, numbers(seed)));
const faces = (count: number, from = 1) => Array.from({ length: count }, (_, i) => face(from + i * 97));

function faceScoring(selfie: Float32Array, score: number, seed: number): Float32Array {
  const other = face(seed);
  const along = similarity(selfie, other);
  const across = toUnitLength(other.map((n, i) => n - along * selfie[i]!));
  return toUnitLength(selfie.map((n, i) => score * n + Math.sqrt(1 - score ** 2) * across[i]!));
}

const cipher = () => LinkKey.create().cipher();
const bytesOf = (record: string) => Uint8Array.from(atob(record), (c) => c.charCodeAt(0));
const textOf = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));

describe("a photo's faces, sealed and opened again", () => {
  it.each([0, 1, 3, 4, 5, 40])("keeps %i faces, in order", async (count) => {
    const key = await cipher();
    const put = faces(count);
    const got = await openRecord(key, EVENT, PHOTO, await sealRecord(key, EVENT, PHOTO, put));
    expect(got).toHaveLength(count);
    got!.forEach((one, i) => {
      expect(one).toHaveLength(SIZE);
      expect(similarity(one, one)).toBeCloseTo(1, 5);
      expect(similarity(one, put[i]!)).toBeGreaterThan(0.999);
    });
  });

  it("keeps the first faces of a crowd too big for one record", async () => {
    const key = await cipher();
    const put = faces(MOST_FACES + 3);
    const got = await openRecord(key, EVENT, PHOTO, await sealRecord(key, EVENT, PHOTO, put));
    expect(got).toHaveLength(MOST_FACES);
    expect(similarity(got![MOST_FACES - 1]!, put[MOST_FACES - 1]!)).toBeGreaterThan(0.999);
  });

  it("uses a new nonce every time, so the same faces never look the same twice", async () => {
    const key = await cipher();
    const put = faces(2);
    const records = await Promise.all(Array.from({ length: 40 }, () => sealRecord(key, EVENT, PHOTO, put)));
    expect(new Set(records.map((record) => textOf(bytesOf(record).slice(0, 12)))).size).toBe(40);
    expect(new Set(records).size).toBe(40);
  });

  it("gives away only roughly how many faces there are, and not that there are none", async () => {
    const key = await cipher();
    const length = async (count: number) => bytesOf(await sealRecord(key, EVENT, PHOTO, faces(count))).length;
    const [none, one, four, five, eight, nine] = await Promise.all([0, 1, 4, 5, 8, 9].map(length));
    expect([one, four]).toEqual([none, none]);
    expect(eight).toBe(five);
    expect(five).toBeGreaterThan(four!);
    expect(nine).toBeGreaterThan(eight!);
  });
});

describe("a record that isn't what it should be stays shut", () => {
  it("with another event's key", async () => {
    const record = await sealRecord(await cipher(), EVENT, PHOTO, faces(1));
    expect(await openRecord(await cipher(), EVENT, PHOTO, record)).toBeNull();
  });

  it("moved to another photo or another event", async () => {
    const key = await cipher();
    const record = await sealRecord(key, EVENT, PHOTO, faces(1));
    expect(await openRecord(key, EVENT, OTHER_PHOTO, record)).toBeNull();
    expect(await openRecord(key, EVENT + 1, PHOTO, record)).toBeNull();
    expect(await openRecord(key, EVENT, PHOTO, record)).toHaveLength(1);
  });

  it("with any one byte changed: the nonce, the faces or the seal", async () => {
    const key = await cipher();
    const bytes = bytesOf(await sealRecord(key, EVENT, PHOTO, faces(1)));
    for (const at of [0, 11, 12, 13, 200, bytes.length - 16, bytes.length - 1]) {
      const changed = bytes.slice();
      changed[at]! ^= 1;
      expect(await openRecord(key, EVENT, PHOTO, textOf(changed)), `byte ${at}`).toBeNull();
    }
  });

  it.each([["cut short", (record: string) => record.slice(0, 40)], ["empty", () => ""], ["not base64", () => "?!"]])("%s", async (_, spoil) => {
    const key = await cipher();
    expect(await openRecord(key, EVENT, PHOTO, spoil(await sealRecord(key, EVENT, PHOTO, faces(1))))).toBeNull();
  });

  it("written by a later version of the app", async () => {
    const key = await cipher();
    const nonce = new Uint8Array(12);
    const additionalData = new TextEncoder().encode(`photoji faces 1 ${EVENT} ${PHOTO}`);
    const seal = async (plain: Uint8Array<ArrayBuffer>) => textOf(new Uint8Array([...nonce, ...new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce, additionalData }, key, plain))]));
    const plain = new Uint8Array(2 + 4 * SIZE);
    plain[0] = 1;
    expect(await openRecord(key, EVENT, PHOTO, await seal(plain))).toEqual([]);
    plain[0] = 2;
    expect(await openRecord(key, EVENT, PHOTO, await seal(plain))).toBeNull();
    plain.set([1, 5]);
    expect(await openRecord(key, EVENT, PHOTO, await seal(plain)), "more faces than it has room for").toBeNull();
  });
});

describe("matching stored faces", () => {
  const selfie = face(5);
  const checkedOnPhone = (selfies: Float32Array[], put: Float32Array[]) => Math.max(-1, ...put.map((one) => selfieScore(selfies, one)));

  it("finds the same photos as checking them on the phone, with scores within 0.004", async () => {
    const key = await cipher();
    const scores = Array.from({ length: 200 }, (_, i) => -0.2 + i * 0.006).filter((score) => Math.abs(score - MATCH_SCORE) > 0.004);
    const photos = scores.map((score, i) => ({ id: `${PHOTO}-${i}`, faces: [faceScoring(selfie, score, 900 + i), faceScoring(selfie, -0.3, 4000 + i)] }));
    const listed = await Promise.all(photos.map(async ({ id, faces: put }) => ({ id, record: await sealRecord(key, EVENT, id, put) })));
    const found = await scoreRecords(key, EVENT, listed, [selfie]);
    let widest = 0;
    for (const { id, faces: put } of photos) {
      const before = checkedOnPhone([selfie], put);
      widest = Math.max(widest, Math.abs(found.get(id)! - before));
      expect(isFound(found.get(id)!), id).toBe(isFound(before));
    }
    expect(widest).toBeLessThan(0.004);
  });

  it("counts the closest of two selfies", async () => {
    const key = await cipher();
    const second = face(77);
    const record = await sealRecord(key, EVENT, PHOTO, [second]);
    expect((await scoreRecords(key, EVENT, [{ id: PHOTO, record }], [selfie])).get(PHOTO)).toBeLessThan(MATCH_SCORE);
    expect((await scoreRecords(key, EVENT, [{ id: PHOTO, record }], [selfie, second])).get(PHOTO)).toBeGreaterThan(0.99);
  });

  it("counts a photo with no faces as checked, and leaves out photos it can't open for the phone to check", async () => {
    const key = await cipher();
    const listed = [
      { id: "none", record: await sealRecord(key, EVENT, "none", []) },
      { id: "missing", record: null },
      { id: "another key", record: await sealRecord(await cipher(), EVENT, "another key", [selfie]) },
      { id: "moved", record: await sealRecord(key, EVENT, "elsewhere", [selfie]) },
    ];
    expect([...(await scoreRecords(key, EVENT, listed, [selfie])).entries()]).toEqual([["none", -1]]);
  });

  it("gets through more photos than it opens at once", async () => {
    const key = await cipher();
    const listed = await Promise.all(Array.from({ length: 230 }, async (_, i) => ({ id: `p${i}`, record: await sealRecord(key, EVENT, `p${i}`, [selfie]) })));
    const scores = await scoreRecords(key, EVENT, listed, [selfie]);
    expect([...scores.keys()]).toEqual(listed.map(({ id }) => id));
  });
});

describe("the server's list of photos and records", () => {
  it("is read into photos, with null where a photo has no record yet", () => {
    expect(parseEventFaces({ photos: [["a", "AAAA"], ["b", null]], next: "5-6" })).toEqual({ photos: [{ id: "a", record: "AAAA" }, { id: "b", record: null }], next: "5-6" });
    expect(parseEventFaces({ photos: [], next: null })).toEqual({ photos: [], next: null });
  });

  it.each([null, {}, { photos: "no", next: null }, { photos: [["a"]], next: null }, { photos: [["a", 5]], next: null }, { photos: [[1, null]], next: null }, { photos: [], next: 5 }, { photos: [] }])("refuses %j", (value) => {
    expect(parseEventFaces(value)).toBeNull();
  });
});

describe("the server's list of photos with no record", () => {
  it("is read into ids", () => {
    expect(parsePhotoIds({ photos: ["a", "b"] })).toEqual(["a", "b"]);
    expect(parsePhotoIds({ photos: [] })).toEqual([]);
  });

  it.each([null, "a", {}, { photos: "a" }, { photos: ["a", 5] }])("refuses %j", (value) => {
    expect(parsePhotoIds(value)).toBeNull();
  });
});
