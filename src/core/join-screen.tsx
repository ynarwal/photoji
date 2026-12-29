import { photoCount, raw, type SafeHtml } from "./html";
import { KeepLinkKey } from "./face-key-parts";
import { Layout, renderPage } from "./layout";

// What only a guest who is already allowed in may see on the join screen.
export type JoinDetails = { date: string; photos: number; cover: string | null; note: string | null };

export const JOIN_CSS = `
body.event.join #top { position: static; --pad: max(var(--space-md), calc((100% - 28rem) / 2)); padding-top: calc(clamp(24px, 9vh, 88px) + env(safe-area-inset-top)); padding-right: var(--pad); }
body.event.join #top h1 { font-size: clamp(40px, 12vw, 60px); line-height: 0.96; letter-spacing: -0.04em; -webkit-line-clamp: 4; line-clamp: 4; text-wrap: balance; }
body.event.join #top .wordmark { flex: 0 0 100%; margin-bottom: var(--space-lg); }
body.event.join > .event-cover { aspect-ratio: 16 / 9; }
body.join .join-note { width: min(28rem, 100% - 32px); margin: 16px auto 0; color: var(--muted); font-size: 15px; font-weight: 400; line-height: 1.6; text-wrap: pretty; overflow-wrap: anywhere; }
body.join main { width: min(28rem, 100% - 32px); max-width: none; margin: 20px auto 0; padding: 0; }
body.join main > p { margin: 0 0 24px; color: var(--fg); font-size: 18px; font-weight: 400; line-height: 1.45; text-wrap: balance; }
body.join main form { display: flex; flex-direction: column; gap: 12px; border: 0; padding: 0; margin: 0; text-align: left; }
body.join main form input { max-width: none; min-height: 56px; }
body.join main form .password-field button.show-password { min-height: 56px; }
body.join main form > p[role=alert] { order: 1; margin: -4px 0 0; color: var(--danger-text); font-size: 13px; line-height: 1.5; }
body.join main form:has(> p[role=alert]) input { border-color: var(--danger-text); }
body.join main form button { order: 2; width: 100%; min-height: 58px; margin: 0; border-radius: var(--radius-button); font-size: 18px; font-weight: 600; }
body.join .join-privacy { order: 3; margin: 0; color: var(--faint); font-size: 12px; font-weight: 400; line-height: 1.45; text-align: center; }
`;

// One layout for the three screens before a guest is in. Without `details` it shows only a title.
export function joinScreen(look: { title: string; head: SafeHtml; icon: string | null }, lead: string, form: SafeHtml,details: JoinDetails | null, status = 200): Promise<Response> {
  const lines = (details?.note ?? "").split(/\r?\n/);
  return renderPage(
    <Layout title={look.title} bodyClass="event join" css={JOIN_CSS} head={<>{raw(look.head)}<KeepLinkKey /></>} icon={look.icon}>
      <header id="top">
        <h1>{look.title}</h1>
        {details ? (
          <>
            <span id="counter" role="img" aria-label={photoCount(details.photos)}>
              {String(details.photos).padStart(3, "0")}
            </span>
            <p id="dateline">{details.date}</p>
          </>
        ) : null}
      </header>
      {details?.cover ? <img class="event-cover" src={details.cover} alt="" /> : null}
      {details?.note ? (
        <p class="join-note">
          {lines.map((line, i) => (
            <>
              {i > 0 ? <br /> : null}
              {line}
            </>
          ))}
        </p>
      ) : null}
      <main>
        <p>{lead}</p>
        {raw(form)}
      </main>
    </Layout>,
    status,
  );
}
