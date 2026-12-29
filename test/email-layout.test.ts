import { describe, expect, it } from "vitest";
import { emailHtml, guestEmailLook, type EmailCompany, type EmailContent } from "../src/core/email";
import type { Corners, SiteTheme } from "../src/core/theme";

const URLS = ["https://x.test/1/thumb", "https://x.test/2/thumb", "https://x.test/3/thumb", "https://x.test/4/thumb", "https://x.test/5/thumb"];

function render(thumbUrls: string[]): string {
  return emailHtml({ preheader: "p", eventName: "Party", paragraphs: ["Hello"], button: { label: "Go", url: "https://x.test/go" }, thumbUrls });
}

describe("the thumbnail row", () => {
  it("shrinks to the screen: a full-width table of four equal cells", () => {
    const html = render(URLS);
    const row = html.match(/<table[^>]*table-layout:fixed[^>]*>/)?.[0] ?? "";
    expect(row).toContain('width="100%"');
    expect(row).toContain("max-width:526px");
    expect(html.match(/<td width="25%"/g)).toHaveLength(4);
  });

  it("keeps the 130px size for Outlook and lets other mail apps scale the picture down", () => {
    const html = render(URLS);
    const images = html.match(/<img [^>]*>/g) ?? [];
    expect(images).toHaveLength(4);
    for (const image of images) {
      expect(image).toContain('width="130"');
      expect(image).toContain("width:100%;max-width:130px;height:auto");
    }
  });

  it("keeps the 2px gap between pictures", () => {
    const html = render(URLS);
    expect(html.match(/padding-left:2px;/g)).toHaveLength(3);
  });
});

const PARTY: EmailContent = { preheader: "p", eventName: "Party", paragraphs: ["Hello"], button: { label: "Go", url: "https://x.test/go" } };
const WIDE = { id: "wide", url: "https://x.test/wide", size: { width: 1200, height: 800 } };
const UPRIGHT = { id: "upright", url: "https://x.test/upright", size: { width: 800, height: 1200 } };
const PHOTOGRAPHER = guestEmailLook({ site_theme: null, site_origin: null, brand: { name: "Vera Lind", colour: "#c8102e", website: null, logo: null } })!;

function company(corners: Corners, header: SiteTheme["theme"]["header"]): EmailCompany {
  return { theme: { ...PHOTOGRAPHER.theme, appName: "Acme", corners, header }, logoUrl: null };
}

const radiiOf = (html: string) => [...new Set([...html.matchAll(/border-radius:([^;]+);/g)].map((match) => match[1]))].sort();

describe("the look", () => {
  it("needs no web font and no stylesheet, so an app that drops them shows the same email", () => {
    const html = emailHtml({ ...PARTY, cover: WIDE, code: { intro: "Your code:", digits: "123456" } });
    expect(html).not.toMatch(/<style|<link|@font-face|@import|var\(--|class=/);
    expect(new Set([...html.matchAll(/font-family:([^;]+);/g)].map((match) => match[1]))).toEqual(new Set(["-apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif"]));
  });

  it("keeps the button's colour on its cell too, for apps that ignore the link's background", () => {
    expect(emailHtml(PARTY)).toMatch(/<td bgcolor="#1b1b1b" style="border-radius:999px;"><a [^>]*background:#1b1b1b;color:#ffffff;/);
  });

  it("rounds the card, the code box and the button as our pages do", () => {
    expect(radiiOf(emailHtml({ ...PARTY, code: { intro: "Your code:", digits: "123456" } }))).toEqual(["16px", "28px", "999px"]);
  });

  it("gives a photographer's guests our corners, and a company's guests the company's", () => {
    expect(radiiOf(emailHtml({ ...PARTY, company: PHOTOGRAPHER }))).toEqual(["27px 27px 0 0", "28px", "999px"]);
    expect(radiiOf(emailHtml({ ...PARTY, company: company("soft", "filled") }))).toEqual(["19px 19px 0 0", "20px", "3px"]);
    expect(radiiOf(emailHtml({ ...PARTY, company: company("square", "filled") }))).toEqual(["0", "0px 0px 0 0"]);
  });
});

describe("the top of the card", () => {
  const coverCell = /<td align="center" bgcolor="#e4e4e4" style="([^"]*)"><img [^>]*style="([^"]*)"/;

  it("rounds a wide cover with the card, and an upright one only behind the picture", () => {
    const [, wideCell, widePicture] = emailHtml({ ...PARTY, cover: WIDE }).match(coverCell)!;
    expect(wideCell).toContain("border-radius:27px 27px 0 0;");
    expect(widePicture).toContain("border-radius:27px 27px 0 0;");
    const [, uprightCell, uprightPicture] = emailHtml({ ...PARTY, cover: UPRIGHT }).match(coverCell)!;
    expect(uprightCell).toContain("border-radius:27px 27px 0 0;");
    expect(uprightPicture).not.toContain("border-radius");
  });

  it("rounds a company's header only when nothing is above it", () => {
    const header = /<td bgcolor="#c8102e" style="(background:#c8102e;padding:24px;[^"]*)">/;
    expect(emailHtml({ ...PARTY, company: company("round", "filled") }).match(header)![1]).toContain("border-radius:27px 27px 0 0;");
    expect(emailHtml({ ...PARTY, company: company("round", "filled"), cover: WIDE }).match(header)![1]).not.toContain("border-radius");
  });
});
