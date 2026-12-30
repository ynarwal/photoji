import { describe, expect, it } from "vitest";
import { namesForLightroom } from "../src/features/favourites/lightroom";

const copied = (...names: string[]) => namesForLightroom(names).copyText;

describe("the file names copied for Lightroom", () => {
  it("are on one line with a comma and a space between them, in the order given", () => {
    expect(copied("DSC_0412.jpg", "DSC_0415.jpg", "_MG_0007.jpg")).toBe("DSC_0412, DSC_0415, _MG_0007");
  });

  it("leave out the last extension, so a RAW file with the same name is found too", () => {
    expect(copied("DSC_0412.JPG", "IMG_0001.jpeg", "P1010412.CR3.jpg", "L1000412.webp")).toBe("DSC_0412, IMG_0001, P1010412.CR3, L1000412");
  });

  it("keep a dot that isn't an extension", () => {
    expect(copied("Smith.0412.jpg", "Smith.0413", ".jpg")).toBe("Smith.0412, Smith.0413, .jpg");
  });

  it("keep what an export adds to a name", () => {
    expect(copied("DSC_0412-web.jpg", "20261229-DSC_0413-2.jpg", "Hochzeit-Müller_0414.jpg")).toBe("DSC_0412-web, 20261229-DSC_0413-2, Hochzeit-Müller_0414");
  });

  it("use only the numbered end of a name with spaces or commas, since Lightroom looks for each piece on its own", () => {
    expect(copied("Smith Wedding 0412.jpg", "Priya & Sam-0413.jpg", "Smith, Jane_0414.jpg")).toBe("0412, Sam-0413, Jane_0414");
  });

  it.each(["Smith (12 of 400).jpg", "DSC_0412 (1).jpg", "DSC_0412(1).jpg", "DSC_0412 copy.jpg", "Smith Wedding 12.jpg", "First dance.jpg", "!DSC_0412.jpg", "+DSC_0412.jpg", "DSC_0412+.jpg", "DSC_0412 .jpg"])(
    "leave out %s, which would find the wrong photos or none",
    (name) => {
      expect(namesForLightroom([name])).toEqual({ copyText: "", copied: 0, cannotSearch: [name], missing: 0 });
    },
  );

  it("account for every photo, also two with the same name", () => {
    const names = ["DSC_0412.jpg", "DSC_0412.jpg", "First dance.jpg", null, null];
    expect(namesForLightroom(names)).toEqual({ copyText: "DSC_0412, DSC_0412", copied: 2, cannotSearch: ["First dance.jpg"], missing: 2 });
  });
});
