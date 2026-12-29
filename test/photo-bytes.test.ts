import { expect, it } from "vitest";

const SOURCE_FILES = import.meta.glob<string>(["../src/**/*.{ts,tsx}", "!../src/**/*.generated.ts"], { query: "?raw", import: "default", eager: true });

const files = Object.entries(SOURCE_FILES).map(([path, source]) => ({ path: path.replace("../src/", ""), source }));
const COUNTS_TOTAL = /UPDATE events SET photo_bytes = photo_bytes [+-]/g;

function matches(pattern: RegExp): string[] {
  return files.flatMap(({ path, source }) => [...source.matchAll(pattern)].map(() => path));
}

it("adds and deletes photo rows in one place each, beside the statement that changes the event's total", () => {
  const added = matches(/\b(?:INSERT|REPLACE)\b[^`"]*?\bINTO photos\b/g);
  const deleted = matches(/\bDELETE FROM photos\b/g);
  expect(added).toEqual(["features/photo-files/queries.ts"]);
  expect(deleted).toEqual(["features/photo-actions/queries.ts"]);
  expect(matches(COUNTS_TOTAL).sort()).toEqual([...added, ...deleted].sort());
});

it("never changes a saved photo's size or moves it to another event, which would leave a total wrong", () => {
  const changes = files.flatMap(({ path, source }) => [...source.matchAll(/\bUPDATE photos SET\b([^`"]*?)\bWHERE\b/g)].map(([, set]) => ({ path, set: set! })));
  expect(changes.length).toBeGreaterThan(0);
  expect(changes.filter(({ set }) => /\b(?:original_bytes|copy_bytes|event_id)\s*=/.test(set))).toEqual([]);
});
