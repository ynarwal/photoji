import { ALBERT_FONT_PRELOAD, BRICOLAGE_FONT_PRELOAD, ICON_LINKS, SHARE_ORIGIN, escapeHtml, previewTags, trusted } from "../core/html";
import { FRAME, FRAMES, HERS, SHEET } from "../drawn/contact-sheet";
import { CROWD, HER_PLACE } from "../drawn/crowd";
import { drawingUrl } from "../drawn/files";
import { aroundFace, loopMark } from "../drawn/loop";
import { SELFIE, SELFIE_FACE } from "../drawn/selfie";
import type { Currency } from "../features/plans";
import { CLOSING_TITLE, GALLERY, HERO, HOW, LANDING_DESCRIPTION, LANDING_TITLE, PRICE, SELFIE_PROMISE } from "./landing-copy";
import { pricePlans } from "./price-plans";
import { BY_EVENT_OR_MONTH, studioHref } from "./studio-copy";
import { CREATE_SIGN_IN, SIGNIN_SCRIPT, SIGNIN_SHEET } from "./signin-sheet";
import { siteBar, siteFooter } from "./site-frame";
import { marketingStylesheetLinks } from "./stylesheet";

const LOADS_AFTER_TEXT = `loading="lazy" decoding="async"`;
const crowdPhoto = () => `<img src="${drawingUrl("crowd")}" alt="" width="${CROWD.width}" height="${CROWD.height}" ${LOADS_AFTER_TEXT}>`;
const foundInCrowd = () => `<div class="crowd" aria-hidden="true">${crowdPhoto()}${loopMark({ on: CROWD, around: aroundFace(HER_PLACE), thickness: 9 })}</div>`;

function photo(index: number): string {
  return `<i class="photo" style="--column:${index % SHEET.columns};--row:${Math.floor(index / SHEET.columns)}"></i>`;
}

const LOOP_ROUND_FRAME = { x: FRAME.width / 2, y: FRAME.height / 2, width: FRAME.width * 1.13, height: FRAME.height * 1.2 };

function contactSheet(): string {
  const frames = Array.from({ length: FRAMES }, (_, index) => {
    const place = HERS.indexOf(index);
    if (place < 0) return `<div class="frame">${photo(index)}</div>`;
    return `<div class="frame hers" style="--place:${place}">${photo(index)}${loopMark({ on: FRAME, around: LOOP_ROUND_FRAME, thickness: 3.2, shape: place })}</div>`;
  });
  return `<div class="frames" aria-hidden="true">${frames.join("")}</div>`;
}

const FIND_HER_SCRIPT = `<script>${trusted(`
(() => {
const sheet = document.querySelector(".frames");
const isStill = matchMedia("(prefers-reduced-motion: reduce)").matches || !("IntersectionObserver" in window);
if (isStill) return;
sheet.classList.add("looking");
new IntersectionObserver(([seen], observer) => {
  if (!seen.isIntersecting) return;
  observer.disconnect();
  sheet.classList.remove("looking");
}, { threshold: 0.35 }).observe(sheet);
})();
`)}</script>`;

function howSection(): string {
  const steps = HOW.steps.map(({ title, text }) => `<li><h3>${title}</h3><p>${text}</p></li>`).join("");
  return `<section class="sheet on-black" id="how" aria-labelledby="how-title">
<h2 id="how-title">${HOW.title} <span>${HOW.found}</span></h2>
${contactSheet()}
<p class="example">${HOW.example}</p>
<ol class="steps">${steps}</ol>
</section>`;
}

const STUDIO = `<p class="studio"><b>Your Studio</b><span>Book</span></p>`;
const FOUND_PHOTOS = `<i class="photo in-crowd"></i>${[7, 16, 25, 34].map(photo).join("")}`;

function phones(): string {
  return `<div class="phones"><p class="visually-hidden">${GALLERY.picture}</p>
<div class="phone" aria-hidden="true"><div class="screen find">${STUDIO}<p class="big">Find your photos</p>${foundInCrowd()}<p class="hint">Your selfie never leaves your phone.</p><p class="key">Take a selfie</p><p class="quiet">See all photos</p></div></div>
<div class="phone" aria-hidden="true"><div class="screen selfie"><img src="${drawingUrl("selfie")}" alt="" width="${SELFIE.width}" height="${SELFIE.height}" ${LOADS_AFTER_TEXT}>${loopMark({ on: SELFIE, around: aroundFace(SELFIE_FACE), thickness: 7, shape: 2 })}<p class="big">Looking for you…</p></div></div>
<div class="phone" aria-hidden="true"><div class="screen found">${STUDIO}<p class="big">There you are.</p><p class="hint">You’re in 9 photos</p><div class="mine">${FOUND_PHOTOS}</div><p class="key">Download all 9</p></div></div>
</div>`;
}

function gallerySection(): string {
  return `<section class="gallery on-white" aria-labelledby="gallery-title">
<div class="beside"><h2 id="gallery-title">${GALLERY.title}</h2><p>${GALLERY.text}</p></div>
${phones()}
</section>`;
}

function promiseSection(): string {
  return `<section class="promise on-yellow" aria-labelledby="promise-title">
<h2 id="promise-title">${SELFIE_PROMISE.title}</h2>
<div><p>${SELFIE_PROMISE.text}</p><a class="more" href="/privacy">${SELFIE_PROMISE.link}</a></div>
</section>`;
}

function priceSection(currency: Currency, createHref: string, studio: string | null): string {
  return `<section class="price${studio ? " three-plans" : ""} on-white" id="price" aria-labelledby="price-title">
<div><h2 id="price-title">${studio ? BY_EVENT_OR_MONTH : PRICE.title}</h2><a class="more" href="/pricing">${PRICE.link}</a></div>
${pricePlans(currency, createHref, studio)}
</section>`;
}

export function landingPage(isHost: boolean, origin = SHARE_ORIGIN, currency: Currency = "usd", isStudioSold = false): string {
  const createHref = isHost ? "/host/new" : CREATE_SIGN_IN;
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${LANDING_TITLE}</title>
${BRICOLAGE_FONT_PRELOAD}${ALBERT_FONT_PRELOAD}
${ICON_LINKS}
<meta name="theme-color" content="#ffc81a">
<meta name="description" content="${LANDING_DESCRIPTION}">
<link rel="canonical" href="${escapeHtml(origin)}/">
${previewTags(LANDING_TITLE, LANDING_DESCRIPTION)}
${marketingStylesheetLinks()}
</head>
<body class="landing home" style="--crowd:url(${drawingUrl("crowd")});--sheet:url(${drawingUrl("sheet")})">
<header class="band on-yellow">${siteBar({ isHost })}</header>
<main>
<section class="hero on-yellow">
<h1>${HERO.title}</h1>
<div class="pitch"><p>${HERO.pitch}</p><a class="cta" href="${createHref}">Create an event</a></div>
${foundInCrowd()}
</section>
${howSection()}
${gallerySection()}
${promiseSection()}
${priceSection(currency, createHref, isStudioSold ? studioHref(isHost) : null)}
<section class="closing on-black">
<h2>${CLOSING_TITLE}</h2>
<a class="cta" href="${createHref}">Create an event</a>
<div class="crowd" aria-hidden="true">${crowdPhoto()}</div>
</section>
</main>
${siteFooter()}
${FIND_HER_SCRIPT}
${isHost ? "" : SIGNIN_SHEET + SIGNIN_SCRIPT}
</body>
</html>`;
}
