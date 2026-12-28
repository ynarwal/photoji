import { describe, expect, it } from "vitest";
import { bookingOf, BUSINESS_NAME_MAX, parseChoice } from "../src/features/leads/booking";
import { contactLink, MESSAGE_MAX, parseContact, parseLead } from "../src/features/leads/lead";

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.append(name, value);
  return data;
}

const GOOD = { name: "Sam Lee", contact: "sam@example.com", message: "We’re getting married in June." };
const refusedField = (fields: Record<string, string>) => {
  const parsed = parseLead(form(fields));
  return parsed.kind === "refused" ? parsed.refusal.field : "none";
};

describe("how a guest can be reached", () => {
  it.each(["sam@example.com", "sam.lee+wedding@mail.example.co.uk", "o'brien@example.com", "SAM@EXAMPLE.COM"])("takes %s as an email address", (address) => {
    expect(parseContact(address)).toEqual({ kind: "email", address });
  });

  it.each(["+61 400 000 000", "(03) 9000 0000", "0400-000-000", "123456"])("takes %s as a phone number", (number) => {
    expect(parseContact(number)).toEqual({ kind: "phone", number });
  });

  it.each([
    "sam",
    "sam@example",
    "a@example.com, b@example.com",
    "a,b@example.com",
    "<sam@example.com>",
    '"Sam"@example.com',
    "sam@example.com;b@example.com",
    "sam lee@example.com",
    "sam@-example.com",
    "sam@example..com",
    "https://evil.example",
    "12345",
    "1234567890123456",
    "+ () -",
    "0400 000 000 call me",
    `${"a".repeat(250)}@example.com`,
  ])("refuses %s", (text) => {
    expect(parseContact(text)).toBeNull();
  });

  it("links to an address without letting it add a copy or a body to the email", () => {
    expect(contactLink({ kind: "email", address: "sam@example.com" })).toBe("mailto:sam@example.com");
    expect(contactLink({ kind: "email", address: "a?cc=b&body=c@example.com" })).toBe("mailto:a%3Fcc%3Db%26body%3Dc@example.com");
    expect(contactLink({ kind: "phone", number: "+61 (400) 000-000" })).toBe("tel:+61400000000");
  });
});

describe("a booking request", () => {
  it("is read with its spaces trimmed, and with no message when that is empty", () => {
    expect(parseLead(form({ name: "  Sam   Lee ", contact: " sam@example.com ", message: "  " }))).toEqual({
      kind: "lead",
      lead: { name: "Sam Lee", contact: { kind: "email", address: "sam@example.com" }, message: null },
    });
  });

  it("needs a name and a way to answer, and says which one is wrong", () => {
    expect(refusedField({ ...GOOD, name: " " })).toBe("name");
    expect(refusedField({ ...GOOD, name: "a".repeat(101) })).toBe("name");
    expect(refusedField({ ...GOOD, name: "a".repeat(100) })).toBe("none");
    expect(refusedField({ ...GOOD, contact: "" })).toBe("contact");
    expect(refusedField({ ...GOOD, contact: "sam" })).toBe("contact");
    expect(refusedField({ ...GOOD, message: "a".repeat(MESSAGE_MAX + 1) })).toBe("message");
    expect(refusedField({ ...GOOD, message: "a".repeat(MESSAGE_MAX) })).toBe("none");
    expect(refusedField({})).toBe("name");
  });

  it("refuses an email address followed by a line break and a header", () => {
    expect(refusedField({ ...GOOD, contact: "sam@example.com\r\nBcc: everyone@example.com" })).toBe("contact");
  });

  it("puts a name with line breaks, control characters or reversed text on one plain line", () => {
    const parsed = parseLead(form({ ...GOOD, name: "Sam\r\nBcc: x@example.com\u0000\u202egnp" }));
    expect(parsed).toMatchObject({ kind: "lead", lead: { name: "Sam Bcc: x@example.com gnp" } });
  });

  it("keeps a message's lines, but no more than one empty one in a row", () => {
    const parsed = parseLead(form({ ...GOOD, message: "Hi\r\n\r\n\r\n\r\nJune 6\u0007\nSam\n\n" }));
    expect(parsed).toMatchObject({ lead: { message: "Hi\n\nJune 6\nSam" } });
  });

  it("ignores a file sent in place of a field", () => {
    const data = form({ contact: GOOD.contact });
    data.append("name", new File(["x"], "name.txt"));
    expect(parseLead(data)).toMatchObject({ kind: "refused", refusal: { field: "name" } });
  });
});

describe("the Book button's setting", () => {
  it("needs a business name to show, and none to hide", () => {
    expect(parseChoice(form({ booking_name: " Lena  Park ", show: "1" }))).toEqual({ kind: "show", name: "Lena Park" });
    expect(parseChoice(form({ booking_name: "", show: "0" }))).toEqual({ kind: "hide" });
    expect(parseChoice(form({ booking_name: " ", show: "1" }))).toEqual({ kind: "refused", error: "Type your business name first." });
    expect(parseChoice(form({ booking_name: "a".repeat(BUSINESS_NAME_MAX), show: "1" })).kind).toBe("show");
    expect(parseChoice(form({ booking_name: "a".repeat(BUSINESS_NAME_MAX + 1), show: "1" })).kind).toBe("refused");
    expect(parseChoice(new FormData()).kind).toBe("refused");
  });

  it("is hidden without a name, and keeps the name while it is hidden", () => {
    expect(bookingOf({ booking_name: "Lena Park", booking_shown: 1 })).toEqual({ kind: "shown", name: "Lena Park" });
    expect(bookingOf({ booking_name: "Lena Park", booking_shown: 0 })).toEqual({ kind: "hidden", name: "Lena Park" });
    expect(bookingOf({ booking_name: null, booking_shown: 0 })).toEqual({ kind: "hidden", name: null });
  });
});
