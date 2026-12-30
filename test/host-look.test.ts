import { expect, it } from "vitest";
import { SIGN_IN_CSS } from "../src/features/auth/sign-in-page";
import { signInPage } from "../src/features/auth/views";
import { FEEDBACK_CSS } from "../src/features/feedback/views";
import { EDIT_EVENT_CSS } from "../src/features/host-event-page/edit-styles";
import { LEADS_CSS } from "../src/features/leads/views";
import { PHOTO_REVIEW_CSS } from "../src/features/photo-review/views";
import { PACK_PICKER_CSS } from "../src/features/plans/pack-picker-styles";
import { PACKS_CSS } from "../src/features/plans/packs-styles";
import { STUDIO_CSS } from "../src/features/plans/studio/styles";
import { TABLE_SIGN_CSS } from "../src/pages/table-sign";

it("heads sign-in and Create your event in Bricolage", async () => {
  expect(SIGN_IN_CSS).toContain(".signin h1 { margin: 0; color: var(--fg); font: 700 clamp(38px, 4.4vw, 60px)/0.98 var(--font-head); letter-spacing: -0.036em; text-wrap: balance; }");
  const create = await (await signInPage("/host/new")).text();
  expect(create).toContain(".create h1 { margin: 0 0 10px; font: 700 38px/1 var(--font-head); letter-spacing: -0.036em; text-wrap: balance; }");
  expect(create).toContain(".create h1 { font-size: 56px; }");
});

it("prints the sample table sign's name in Bricolage on a card with small corners, smaller when the name is long", async () => {
  expect(TABLE_SIGN_CSS).toMatch(/\.sign \{[^}]*border-radius: var\(--radius-mark\); background: var\(--print-white\);/);
  expect(TABLE_SIGN_CSS).toContain(".sign b { display: block; font: 700 24px/1.04 var(--font-head); letter-spacing: -0.03em; overflow-wrap: anywhere; text-wrap: balance; }");
  const create = await (await signInPage("/host/new")).text();
  expect(create).toContain(".create .sign b.long { font-size: 17px; -webkit-line-clamp: 3; }");
  expect(create).toContain(".create .sign b { font-size: 34px; }\n  .create .sign b.long { font-size: 24px; }");
});

it("sets prices in Bricolage and what is left to use in the counting font", () => {
  expect(STUDIO_CSS).toContain(".studio .month b { color: var(--fg); font: 700 44px/1 var(--font-head); letter-spacing: -0.036em; }");
  expect(PACK_PICKER_CSS).toContain("font: 700 44px/1 var(--font-head); letter-spacing: -0.036em; -webkit-text-size-adjust: 100%; text-size-adjust: 100%; }");
  expect(PACK_PICKER_CSS).toMatch(/\.picker \.choices label \{[^}]*font: 700 22px\/1 var\(--font-head\); letter-spacing: -0\.02em;/);
  expect(PACK_PICKER_CSS).toContain(".stepper output { min-width: 64px; color: var(--fg); font: 700 38px/1 var(--font-head); letter-spacing: -0.03em; text-align: center; }");
  expect(PACKS_CSS).toContain(".packs #pack-left b { color: var(--fg); font: 500 30px/1.1 var(--mono);");
});

it("leaves the headings of the pack and Studio cards to the shared card heading", () => {
  expect(PACKS_CSS).not.toMatch(/\.packs h2/);
  expect(STUDIO_CSS).not.toMatch(/\.studio h2/);
});

it("gives small photos and logos small corners, so the round buttons' radius never crops them", () => {
  expect(PHOTO_REVIEW_CSS).toContain(".pending-photo img { width: 56px; height: 56px; border-radius: var(--radius-mark); object-fit: cover; }");
  expect(LEADS_CSS).toMatch(/#book \.from img \{[^}]*border-radius: var\(--radius-mark\); \}/);
});

it("marks paid parts of Edit event in our yellow and heads its groups in Bricolage", () => {
  expect(EDIT_EVENT_CSS).toContain(".edit-row .plan-stamp { flex: none; display: inline-flex; align-items: center; height: 22px; padding: 0 9px; border-radius: var(--radius-pill); background: var(--yellow); color: var(--on-yellow); font: 600 12px/1 var(--font); }");
  expect(EDIT_EVENT_CSS).toContain("#edit-more-sheet h3 { margin: 20px 0 var(--space-sm); color: var(--fg); font: 700 20px/1.15 var(--font-head); letter-spacing: -0.025em; }");
});

it("lights the feedback camera in our yellow", () => {
  expect(FEEDBACK_CSS).toContain(".feedback .camera .lens { fill: var(--yellow);");
});
