import type { Feature } from "../../core/feature";
import { bookingOf } from "./booking";
import { emailWaitingLeads } from "./lead-email";
import { bookingName, bookingNameStatement, deleteOldAttempts, LEADS_LISTED, leadsFrom, leadsStatement } from "./queries";
import { routes } from "./routes";
import { BookingSheet, bookingSetting, BookStrip, DeleteLeadSheet, LEADS_CSS, LeadsCard } from "./views";

export { type Booking, bookingOf } from "./booking";

export const leads: Feature = {
  name: "leads",
  basePath: "/",
  routes,
  css: LEADS_CSS,
  hostEventPage: {
    settingBeforeJustMe: (event) => bookingSetting(bookingOf(event)),
    sheetBeforeJustMe: (event) => BookingSheet({ event, booking: bookingOf(event) }),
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
          const name = bookingName(result);
          return name === null ? {} : { strip: BookStrip({ token: event.share_token, name }) };
        },
      };
    },
  },
  scheduled: (env) => deleteOldAttempts(env),
  everyFiveMinutes: (env) => emailWaitingLeads(env),
};
