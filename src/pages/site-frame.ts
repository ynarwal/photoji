import { CONTACT_ADDRESS, escapeHtml, homeLink, safeHtml, type SafeHtml } from "../core/html";

type SitePage = "/pricing" | "/organisers";

const pageLink = (href: SitePage, label: string, current?: SitePage) => safeHtml`<a href="${escapeHtml(href)}"${href === current ? safeHtml` aria-current="page"` : safeHtml``}>${escapeHtml(label)}</a>`;

export function siteBar({ isHost, current }: { isHost: boolean; current?: SitePage }): SafeHtml {
  const account = isHost ? safeHtml`<a href="/host">Your events</a>` : safeHtml`<a href="/login">Sign in</a>`;
  return safeHtml`<div class="brand">${homeLink()}<nav aria-label="Site"><a class="how-link" href="/#how">How it works</a>${pageLink("/pricing", "Pricing", current)}${account}</nav></div>`;
}

export function siteFooter(current?: SitePage): SafeHtml {
  return safeHtml`<footer class="on-black">${homeLink()}<nav aria-label="More">${pageLink("/pricing", "Pricing", current)}${pageLink("/organisers", "For organisers", current)}<a href="/demo">Sample event</a><a href="/feedback">Feedback</a><a href="mailto:${escapeHtml(CONTACT_ADDRESS)}">Contact</a><a href="/privacy">Privacy</a><a href="/terms">Terms</a></nav><small>Looking for an event? Open your host’s link or QR code.</small></footer>`;
}
