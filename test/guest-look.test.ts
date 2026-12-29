import { expect, it } from "vitest";
import { JOIN_CSS } from "../src/core/join-screen";
import { INVITATION_CSS } from "../src/features/event-page/invitation";
import { emailPage } from "../src/features/invites/views";
import { TOKENS_CSS } from "../src/pages/tokens";

it("rounds a guest's buttons, inputs and sheets, and leaves the photographer's pages as they were", () => {
  expect(TOKENS_CSS).toContain(":root:where(:has(> body.event)) { --radius-button: 999px; --radius-control: 16px; --radius-sheet: 28px; }");
  expect(TOKENS_CSS).toContain("--radius-button: 3px;");
});

it("sets the invitation after the photos in the heading font", () => {
  expect(INVITATION_CSS).toContain("#create-event h2 { margin: 8px 0 4px; color: var(--fg); font: 700 28px/1.05 var(--font-head); letter-spacing: -0.03em; }");
});

it("shows the pages about an invite as a join screen, with their heading in the header", async () => {
  const page = await emailPage("Check your email", "We sent you a link.").text();
  expect(page).toContain('<body class="event join">');
  expect(page).toMatch(/<header id="top">.*<h1>Check your email<\/h1><\/header>/);
  expect(page).toContain(JOIN_CSS);
});
