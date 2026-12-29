import type { Feature } from "../../core/feature";
import type { OwnedEvent } from "../../core/host-session";
import { brandLogo } from "../../core/layout";
import { bookingOf, type Booking } from "./booking";
import { emailWaitingLeads } from "./lead-email";
import { bookingName, bookingNameStatement, deleteOldAttempts, LEADS_LISTED, leadsFrom, leadsStatement } from "./queries";
import { routes } from "./routes";
import { BookingSheet, bookingSetting, DeleteLeadSheet, LEADS_CSS, LeadsCard, PhotographerStrip } from "./views";

export { type Booking, bookingOf } from "./booking";

function bookingOn(event: OwnedEvent): Booking {
  return bookingOf({ ...event, booking_name: event.brand?.name ?? event.booking_name });
}

export const leads: Feature = {
  name: "leads",
  basePath: "/",
  routes,
  css: LEADS_CSS,
  hostEventPage: {
    settingBeforeJustMe: (event) => bookingSetting(bookingOn(event)),
    sheetBeforeJustMe: (event) => BookingSheet({ event, booking: bookingOn(event) }),
    load: (env, event) => ({
      statement: leadsStatement(env, event.id),
      render: (result) => {
        const received = leadsFrom(result);
        if (received.length === 0) return {};
        return {
          cardAfterShare: LeadsCard({ event, leads: received, listed: LEADS_LISTED }),
          sheetAtEnd: received.map((lead) => DeleteLeadSheet({ eventId: event.id, lead })),
        };
      },
    }),
  },
  eventPage: {
    load: (env, { event, isHost }) => {
      if (isHost) return null;
      return {
        statement: bookingNameStatement(env, event.id),
        render: (result) => {
          const typedName = bookingName(result);
          const name = event.brand?.name ?? typedName;
          if (name === null) return {};
          const logo = event.brand ? brandLogo(event.brand) : null;
          const strip = PhotographerStrip({ token: event.share_token, name, logo, website: event.brand?.website ?? null, takesBookings: typedName !== null });
          return event.site_id === null ? { masthead: strip } : { strip };
        },
      };
    },
  },
  scheduled: (env) => deleteOldAttempts(env),
  everyFiveMinutes: (env) => emailWaitingLeads(env),
};
