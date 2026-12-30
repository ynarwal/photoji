import { byId } from "../../../client/dom/find";
import { fromServer } from "../../../client/dom/server-html";

const card = byId("favourites");
const status = byId("favourites-status");

async function showPeople(): Promise<void> {
  const html = await fetch(`/host/events/${card.dataset.eventId}/favourites`)
    .then((res) => (res.ok ? res.text() : null))
    .catch(() => null);
  const people = html === null ? null : fromServer(html);
  const nobodyLikedAny = people !== null && people.querySelector("li") === null;
  if (nobodyLikedAny) return;
  card.hidden = false;
  if (people) status.replaceWith(people);
  else status.textContent = "Couldn’t load the list. Check your signal, then reload the page.";
}

// The list reads every like of the event, so it waits until the card is on screen.
const cardWatcher = new IntersectionObserver(([seen]) => {
  if (!seen?.isIntersecting) return;
  cardWatcher.disconnect();
  void showPeople();
});

if (card.hidden) void showPeople();
else cardWatcher.observe(card);
