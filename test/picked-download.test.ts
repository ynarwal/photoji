import { expect, it } from "vitest";
import { pickedDownload } from "../src/features/event-page/client/_picked-download";

const beach = { id: "a1", address: "/e/tok/photos/a1/original", saveName: "beach.jpg" };
const cake = { id: "b2", address: "/e/tok/photos/b2/original", saveName: "cake.jpg" };

it("downloads one picked photo as itself, under its own name", () => {
  expect(pickedDownload([beach], { token: "tok", isIphoneApp: false })).toEqual({ href: "/e/tok/photos/a1/original", download: "beach.jpg" });
});

it("downloads several picked photos as a zip", () => {
  expect(pickedDownload([beach, cake], { token: "tok", isIphoneApp: false })).toEqual({ href: "/e/tok/photos.zip?ids=a1,b2", download: "" });
});

it("keeps the zip for one photo in an iPhone's Home Screen app", () => {
  expect(pickedDownload([beach], { token: "tok", isIphoneApp: true })).toEqual({ href: "/e/tok/photos.zip?ids=a1", download: "" });
});
