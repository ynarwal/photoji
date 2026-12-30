import { expect, it } from "vitest";
import { HOST_EVENT_CSS } from "../src/features/host-event-page/styles";
import { INVITES_CSS } from "../src/features/invites/views";
import { SHARED_CSS } from "../src/pages/styles";

it("divides the rows inside host sheets with hairlines", () => {
  expect(INVITES_CSS).toContain("border-top: 1px solid var(--hairline); }");
});

it("heads the settings groups, the cards and the sheets in 24px Bricolage, and leaves small labels to a guest's sheets", () => {
  expect(SHARED_CSS).toContain("dialog.sheet h2, #delete-title, body.host :is(main .section-label, .card h2) { margin: 0 0 var(--space-sm); color: inherit; font: 700 24px/1.1 var(--font-head); letter-spacing: -0.03em; }");
  expect(SHARED_CSS).toContain("body.host :is(main .section-label, .card h2) { margin-bottom: var(--space-md); }\nbody.host h2 { text-wrap: balance; }");
  expect(HOST_EVENT_CSS).not.toContain(".section-label {");
  expect(SHARED_CSS).toContain(".section-label, dialog.sheet h2.section-label { margin: 0 0 var(--space-sm); color: var(--muted); font: 600 13px/1.25 var(--font);");
});

it("keeps settings and share rows flat, without the key shadow, even while pressed", () => {
  expect(HOST_EVENT_CSS).toMatch(/\n\.settings-group \.setting-row \{[^}]*border-radius: 0; box-shadow: none;/);
  expect(HOST_EVENT_CSS).toMatch(/\n\.sharecard \.action, #qr-sheet \.action, #slideshow-sheet \.action \{[^}]*border-radius: 0; box-shadow: none;/);
  expect(HOST_EVENT_CSS).toContain("body.host :is(.setting-row, .action):active { box-shadow: none; transform: none; }");
});

it("draws radios as 20px rings with an ink dot that springs in only when motion is allowed", () => {
  expect(SHARED_CSS).toMatch(/fieldset\.mode input\[type="radio"\], dialog\.sheet input\[type="radio"\] \{ appearance: none;[^}]*width: 20px; height: 20px;[^}]*border: 1\.5px solid var\(--dim\); border-radius: 50%;/);
  expect(SHARED_CSS).toContain('fieldset.mode input[type="radio"]:checked, dialog.sheet input[type="radio"]:checked { border-color: var(--fg); }');
  expect(SHARED_CSS).toMatch(/@media \(prefers-reduced-motion: no-preference\) \{ fieldset\.mode input\[type="radio"\]::before[^}]*transition: transform/);
  expect(SHARED_CSS).not.toMatch(/input\[type="radio"\] \{[^}]*accent-color/);
});
