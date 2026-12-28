import { HOST_EVENT_BASE_PATH, type Feature } from "../../core/feature";
import { reviewLists, reviewListsStatement } from "./queries";
import { routes } from "./routes";
import { PHOTO_REVIEW_CSS, ReportedCard, ReviewCard, ReviewDeleteSheet, ReviewLink, ReviewSheet } from "./views";

export const photoReview: Feature = {
  name: "photo-review",
  basePath: HOST_EVENT_BASE_PATH,
  routes,
  css: PHOTO_REVIEW_CSS,
  hostEventPage: {
    load: (env, event) => ({
      statement: reviewListsStatement(env, event.id),
      render: (result) => {
        const { pending, reported } = reviewLists(result);
        const hasPending = pending.length > 0;
        return {
          cardAfterHeader: [hasPending ? ReviewLink({ count: pending.length }) : null, reported.length ? ReportedCard({ event, reported }) : null],
          cardAfterShare: hasPending ? ReviewCard({ event, pending }) : null,
          sheetAtEnd: hasPending || reported.length ? [ReviewSheet({ event }), ReviewDeleteSheet()] : [],
        };
      },
    }),
  },
};
