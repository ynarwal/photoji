import { clientScriptUrl } from "../core/client-scripts";
import { escapeHtml } from "../core/html";
import { photoAt, type LandingSample } from "../features/demo";
import { DOWNLOAD_ICON } from "../icons";
import { ORIGINALS } from "./landing-copy";
import { demoHeading, say } from "./landing-demo";

export function originalsSection(sample: LandingSample): string {
  const { alt, at } = sample.closeUp;
  const focus = at.map((share) => `${share * 100}%`).join(" ");
  return `<section class="originals demo" aria-labelledby="originals-title" data-nearby-script="${clientScriptUrl("magnifier")}">
${demoHeading({ name: "originals", title: ORIGINALS.title, lede: say(sample, "lede-originals") })}
<div class="tray"><div class="viewer"><div class="glass"><img class="glass-photo" data-photo="closeUp.0/display" src="${photoAt(sample, "closeUp.0/display")}" alt="${escapeHtml(alt)}" loading="lazy" style="object-position: ${focus}"><span class="lens" data-needs-script hidden><img alt=""></span></div><div class="viewer-bar">${say(sample, "close-up-guest", "b")}<span class="viewer-hint" data-needs-script hidden>Move the glass over the photo</span>${DOWNLOAD_ICON}</div></div></div>
</section>`;
}
