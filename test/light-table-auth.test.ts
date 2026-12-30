import { expect, it } from "vitest";
import { SHARED_CSS } from "../src/pages/styles";

it("heads the sign-in and unsubscribed pages in Bricolage, 36 to 44px by the width of the screen", () => {
  expect(SHARED_CSS).toContain("body.auth h1 { margin: 0 0 var(--space-sm); font: 700 clamp(36px, 5vw, 44px)/1 var(--font-head); letter-spacing: -0.036em; text-wrap: balance; }");
  expect(SHARED_CSS).not.toMatch(/body\.host\.auth \.appbar \{[^}]*background: none/);
  expect(SHARED_CSS).toContain("body.host.auth .appbar h1 { margin: 0 0 var(--space-sm); }");
});

it("centres the sign-in column under a wordmark at the top left of the screen", () => {
  expect(SHARED_CSS).toMatch(/body\.auth \{ display: flex; flex-direction: column; justify-content: center; min-height: 100vh; min-height: 100dvh;/);
  expect(SHARED_CSS).toContain("body.auth .wordmark { position: absolute; top: env(safe-area-inset-top); left: calc(var(--space-md) + env(safe-area-inset-left)); display: flex; align-items: center; height: 56px; margin: 0; }");
  expect(SHARED_CSS).not.toMatch(/body\.auth[^}]*uppercase/);
  expect(SHARED_CSS).not.toMatch(/body\.auth[^}]*border-radius: 1[46]px/);
});
