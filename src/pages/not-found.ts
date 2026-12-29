import { VIEWPORT_META, escapeHtml, iconLinks } from "../core/safe-html";
import { homeLink } from "../core/wordmark";
import { stylesheetLink } from "./stylesheet";

export const NOT_FOUND_LABEL = "Link not working";

export const NOT_FOUND_EXPLANATION = "This link may be old or mistyped. Ask the host for the current link or QR code.";

// How a company's address shows these pages: its app's name where our wordmark goes, its theme's CSS and its icon links. It has no
// home page, so the page links nowhere.
export type CompanyLook = { appName: string; css: string; icons: string };

const HOME_ACTION = `<a class="home" href="/">Go to the home page</a>`;

export function messagePage(title: string, label: string, explanation: string, action = HOME_ACTION, company: CompanyLook | null = null): string {
  const band = company ? `<span class="wordmark">${escapeHtml(company.appName)}</span>` : homeLink();
  const companyStyle = company ? `<style>${company.css}</style>\n` : "";
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
${VIEWPORT_META}
<title>${title}</title>
${company ? company.icons : iconLinks(null)}
<meta name="robots" content="noindex">
${stylesheetLink()}
<style>
body.not-found { --pad: var(--space-md); max-width: none; padding: 0 0 calc(16px + env(safe-area-inset-bottom)); }
.not-found .band { display: flex; align-items: center; height: calc(56px + env(safe-area-inset-top)); margin: 0; padding: env(safe-area-inset-top) var(--pad) 0; background: none; }
.not-found main { max-width: 30rem; margin: clamp(32px, 12vh, 120px) auto 0; padding-inline: var(--pad); }
.not-found .label { margin: 0 0 var(--space-md); color: var(--fg); font: 700 clamp(44px, 13vw, 72px)/0.94 var(--font-head); letter-spacing: -0.04em; text-wrap: balance; }
.not-found p { margin: 0; color: var(--muted); font-size: 17px; line-height: 1.5; text-wrap: pretty; }
.not-found p a { color: var(--fg); }
.not-found .home { display: flex; width: 100%; border: 0; font: 600 18px/1 var(--font); cursor: pointer; align-items: center; justify-content: center; min-height: 58px; margin-top: var(--space-xl); border-radius: var(--radius-pill); background: var(--accent); color: var(--accent-fg); text-decoration: none; }
</style>
${companyStyle}</head>
<body class="not-found">
<header class="band">${band}</header>
<main>
<h1 class="label">${label}</h1>
<p>${explanation}</p>
${action}
</main>
</body>
</html>`;
}

export function notFoundPage(company: CompanyLook | null = null): string {
  return messagePage("Link not working", NOT_FOUND_LABEL, NOT_FOUND_EXPLANATION, company ? "" : HOME_ACTION, company);
}

// The same for every event number and every visitor, so it never says which events exist. The link is relative for the same reason.
export function hostOnlyPage(): string {
  const heading = "Only the host can open this page";
  const explanation = "If this is your event, sign in with the email you created it with. Expired events are deleted.";
  return messagePage(heading, heading, explanation, `<a class="home" href="?sign-in">Sign in</a>`);
}

export function offlinePage(company: CompanyLook | null = null): string {
  return messagePage("You’re offline", "You’re offline", "Your photos will upload when you’re back online and open the event again.", company ? "" : HOME_ACTION, company);
}
