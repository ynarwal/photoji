import { PACK_COUNTS, PACK_DISCOUNTS, packCost, percentOff, type PackCount } from "./packs";
import { price, type Currency } from "./prices";

type PackPickerProps = { currency: Currency; start: PackCount; isSignedIn: boolean };

// Signed out, the choice goes in the address, so signing in can bring it back.
export function PackPicker({ currency, start, isSignedIn }: PackPickerProps) {
  return (
    <form method={isSignedIn ? "post" : "get"} action="/host/packs" class="picker">
      {isSignedIn ? <input type="hidden" name="currency" value={currency} /> : null}
      <CountSlider start={start} />
      <CountChoices start={start} />
      <div class="quotes">
        {PACK_COUNTS.map((events) => (
          <Quote events={events} currency={currency} />
        ))}
      </div>
      <p class="settled-quote" role="status"></p>
      <button type="submit">
        Buy{" "}
        {PACK_COUNTS.map((events) => (
          <span class={`count of-${events}`}>{events}</span>
        ))}{" "}
        events
      </button>
    </form>
  );
}

// Every count is a radio button, so the form works without a script. With one, these controls move between them.
// They show as soon as scripts are on, so they stay disabled until the script has wired them up.
function CountSlider({ start }: { start: PackCount }) {
  const place = PACK_COUNTS.indexOf(start);
  const last = PACK_COUNTS.length - 1;
  return (
    <div class="count-slider">
      <label for="pack-count">How many events?</label>
      <div class="stepper">
        <button type="button" class="less" aria-label="Fewer events" disabled>
          −
        </button>
        <output for="pack-count">{start}</output>
        <button type="button" class="more" aria-label="More events" disabled>
          +
        </button>
      </div>
      <input type="range" id="pack-count" min="0" max={last} value={place} autocomplete="off" disabled style={`--done: ${(place / last) * 100}%`} />
      <div class="ladder" role="group" aria-label="Discounts">
        {PACK_DISCOUNTS.map(({ from, percent }) => (
          <button type="button" data-from={from} data-percent={percent} aria-pressed={percent === percentOff(start) ? "true" : "false"} disabled>
            <b>{percent}% off</b> from {from}
          </button>
        ))}
      </div>
    </div>
  );
}

function CountChoices({ start }: { start: PackCount }) {
  return (
    <fieldset class="counts">
      <legend>How many events?</legend>
      <div class="choices">
        {PACK_COUNTS.map((events) => (
          <label>
            <input type="radio" name="events" value={events} checked={events === start} aria-label={`${events} events, ${percentOff(events)}% off`} />
            {events}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function Quote({ events, currency }: { events: PackCount; currency: Currency }) {
  const { each, total, saved } = packCost(events, currency);
  return (
    <p class={`quote count of-${events}`}>
      <b>{price(total, currency)}</b> <span>once. That’s {price(each, currency)} an event, and you save {price(saved, currency)}.</span>
    </p>
  );
}
