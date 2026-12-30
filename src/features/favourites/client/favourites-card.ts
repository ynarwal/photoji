import { byId } from "../../../client/dom/find";
import { fromServer } from "../../../client/dom/server-html";

const card = byId("favourites");
const status = byId("favourites-status");

async function showPeople(): Promise<void> {
  const html = await fetch(`/host/events/${card.dataset.eventId}/favourites`)
    .then((res) => (res.ok ? res.text() : null))
    .catch(() => null);
  if (html === null) {
    status.textContent = "Couldn’t load the list. Check your signal, then reload the page.";
    return;
  }
  const people = fromServer(html);
  if (people.querySelector("li")) status.replaceWith(people);
  else card.remove();
}

// The list reads every like of the event, so it waits until the card is on screen.
const cardWatcher = new IntersectionObserver(([seen]) => {
  if (!seen?.isIntersecting) return;
  cardWatcher.disconnect();
  void showPeople();
});
cardWatcher.observe(card);
