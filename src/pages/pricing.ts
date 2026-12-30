import { ALBERT_FONT_PRELOAD, BRICOLAGE_FONT_PRELOAD, ICON_LINKS, SHARE_ORIGIN, escapeHtml, previewTags } from "../core/html";
import type { Currency } from "../features/plans";
import { pricePlans } from "./price-plans";
import { PRICING_CLOSING_TITLE, PRICING_EVERY_EVENT, PRICING_INCLUDES_TITLE, PRICING_PACK, PRICING_PAGE_TEXT, PRICING_PAGE_TITLE, PRICING_PAID_EVENTS, PRICING_TITLE, QUESTIONS_TITLE, pricingDescription, pricingQuestions } from "./pricing-copy";
import { CREATE_SIGN_IN, SIGNIN_SCRIPT, SIGNIN_SHEET } from "./signin-sheet";
import { siteBar, siteFooter } from "./site-frame";
import { ONE_PLAN_TITLE, STUDIO_INCLUDES, STUDIO_SECTION, studioDescription, studioHref, studioPageText } from "./studio-copy";
import { marketingStylesheetLinks } from "./stylesheet";

const EVENT_INCLUDES = { title: PRICING_INCLUDES_TITLE, everyEvent: PRICING_EVERY_EVENT.title, onThePlan: PRICING_PAID_EVENTS.title };

function includesSection(isStudioSold: boolean): string {
  const titles = isStudioSold ? STUDIO_INCLUDES : EVENT_INCLUDES;
  const every = PRICING_EVERY_EVENT.features.map((feature) => `<li>${feature}</li>`).join("");
  const paid = PRICING_PAID_EVENTS.features.map(({ name, text }) => `<li><b>${name}</b> <span>${text}</span></li>`).join("");
  return `<section class="price-includes on-black" aria-labelledby="includes-title">
<h2 id="includes-title">${titles.title}</h2>
<div class="lists">
<div class="every-event"><h3>${titles.everyEvent}</h3><ul>${every}</ul></div>
<div class="paid-events"><h3>${titles.onThePlan}</h3><ul>${paid}</ul></div>
</div>
</section>`;
}

function packsSection(isHost: boolean): string {
  const href = isHost ? "/host/packs" : "/login?next=/host/packs";
  return `<section class="price-packs beside on-yellow" aria-labelledby="packs-title">
<h2 id="packs-title">${PRICING_PACK.title}</h2>
<div><p><b>${PRICING_PACK.discount}</b> ${PRICING_PACK.from}. ${PRICING_PACK.text}</p><a class="more" href="${href}">${PRICING_PACK.link}</a></div>
</section>`;
}

function studioSection(isHost: boolean): string {
  return `<section class="price-packs beside on-yellow" aria-labelledby="studio-title">
<h2 id="studio-title">${STUDIO_SECTION.title}</h2>
<div><p>${STUDIO_SECTION.text}</p><a class="more" href="${studioHref(isHost)}">${STUDIO_SECTION.link}</a></div>
</section>`;
}

function questionsSection(currency: Currency, isStudioSold: boolean): string {
  const answers = pricingQuestions(currency, isStudioSold).map(({ question, answer }) => `<div><h3>${question}</h3><p>${answer}</p></div>`).join("");
  return `<section class="price-questions on-white" aria-labelledby="questions-title">
<h2 id="questions-title">${QUESTIONS_TITLE}</h2>
<div class="answers">${answers}</div>
</section>`;
}

export function pricingPage(isHost: boolean, origin = SHARE_ORIGIN, currency: Currency = "usd", isStudioSold = false): string {
  const createHref = isHost ? "/host/new" : CREATE_SIGN_IN;
  const description = isStudioSold ? studioDescription(currency) : pricingDescription(currency);
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${PRICING_PAGE_TITLE}</title>
${BRICOLAGE_FONT_PRELOAD}${ALBERT_FONT_PRELOAD}
${ICON_LINKS}
<meta name="theme-color" content="#ffc81a">
<meta name="description" content="${description}">
<link rel="canonical" href="${escapeHtml(origin)}/pricing">
${previewTags(PRICING_PAGE_TITLE, description)}
${marketingStylesheetLinks()}
</head>
<body class="landing">
<header class="band on-yellow">${siteBar({ isHost, current: "/pricing" })}</header>
<main>
<section class="price-top beside on-yellow" aria-labelledby="pricing-title">
<h1 id="pricing-title">${isStudioSold ? ONE_PLAN_TITLE : PRICING_TITLE}</h1>
<p>${isStudioSold ? studioPageText(currency) : PRICING_PAGE_TEXT}</p>
</section>
<section class="price-plans on-white" aria-label="${isStudioSold ? "Free events and the monthly plan" : "Free and paid events"}">${pricePlans(currency, createHref, isStudioSold ? studioHref(isHost) : null)}</section>
${includesSection(isStudioSold)}
${isStudioSold ? studioSection(isHost) : packsSection(isHost)}
${questionsSection(currency, isStudioSold)}
<section class="closing on-black">
<h2>${PRICING_CLOSING_TITLE}</h2>
<a class="cta" href="${createHref}">Create an event</a>
</section>
</main>
${siteFooter("/pricing")}
${isHost ? "" : SIGNIN_SHEET + SIGNIN_SCRIPT}
</body>
</html>`;
}
