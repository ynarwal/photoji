import { eventFan } from "./event-fan";
import { SEVERAL } from "./landing-copy";

export function severalEventsSection(): string {
  return `<section class="several offer-show flip" aria-labelledby="several-title">
<div class="offer-words"><h2 id="several-title">${SEVERAL.title}</h2><p>${SEVERAL.text}</p><a class="offer-act" href="/organisers">${SEVERAL.link}</a></div>
${eventFan()}
</section>`;
}
