import type { Child } from "hono/jsx";
import { DOCTYPE, ALBERT_FONT_PRELOAD, BRICOLAGE_FONT_PRELOAD, HOST_PAGE_TRANSITION, iconLinks, VIEWPORT_META, contentSecurityPolicy, installHead, previewTags, raw, safeHtml, styleText, type CompanyPreview, type SafeHtml } from "./html";
import type { EventRow } from "./event";
import type { CompanySite } from "./queries";
import { brandFileUrl, type Brand, type EventLook } from "./brand";
import { themeFileUrl, themeIconUrl } from "./theme";
import { lookCss, themeBarColours, themeCssFile } from "./theme-css";
import { originFor } from "./site";
import { escapeHtml } from "./safe-html";
import { MARKETING_STYLESHEET_URL, stylesheet, stylesheetUrl } from "../pages/stylesheet";
import { CLOSE_ICON } from "../icons";


export const NOINDEX_TAG = safeHtml`<meta name="robots" content="noindex, nofollow">`;

// The theme as a file is kept for a year, but its route sits behind the event's password and invite gates. Screens
// a guest sees before getting in carry it inline instead; it holds only colours and corners. A guest's first visit
// carries every style inline, since on a slow connection a linked file arrives with the photos, seconds after the page.
export type StyleDelivery = "linked" | "inline";

export function themeStyle(look: EventLook): SafeHtml {
  const css = lookCss(look);
  return css === "" ? safeHtml`` : safeHtml`<style>${styleText(css)}</style>`;
}

function themeLook(event: EventRow, look: EventLook, delivery: StyleDelivery): SafeHtml {
  if (delivery === "inline" || look.siteId === null) return themeStyle(look);
  const { siteId, theme } = look;
  return safeHtml`<link rel="stylesheet" href="${escapeHtml(themeFileUrl(event.share_token, themeCssFile(theme, siteId)))}">`;
}

// A company's theme can bring its own heading font, so its pages don't fetch ours early.
const NO_PRELOAD = safeHtml``;

// Everything a guest-facing page needs in <head> for this event: install links, and its company's theme or photographer's brand, which never shows our name.
export function guestHead(event: EventRow, look: EventLook | null = null, delivery: StyleDelivery = "linked"): SafeHtml {
  const manifest = `/e/${event.share_token}/manifest.webmanifest`;
  const description = `Add your photos to ${event.name}`;
  if (look) {
    const preview = lookPreviewTags(event, look, event.name, description);
    return safeHtml`${NOINDEX_TAG}${installHead(manifest, themeBarColours(look.theme))}${preview}${look.siteId === null ? BRICOLAGE_FONT_PRELOAD : NO_PRELOAD}${ALBERT_FONT_PRELOAD}${themeLook(event, look, delivery)}`;
  }
  return safeHtml`${NOINDEX_TAG}${installHead(manifest)}${previewTags(event.name, description)}${BRICOLAGE_FONT_PRELOAD}${ALBERT_FONT_PRELOAD}`;
}

export function guestTitle(event: EventRow, look: EventLook | null): string {
  return look ? `${event.name} · ${look.theme.appName}` : event.name;
}

function lookPreview(event: Pick<EventRow, "site_origin">, look: EventLook): CompanyPreview {
  const origin = originFor(event);
  const { appName, preview } = look.theme;
  if (look.siteId === null) return { appName, origin, image: look.brand.logo ? brandFileUrl(look.brand.logo.card) : null };
  return { appName, origin, image: preview ? `/site-previews/${look.siteId}/${preview}` : null };
}

// A link preview names the company's app or the photographer, with their own image. The image sits outside the event
// link, since a chat app fetching a link's preview has no password or invite.
export function lookPreviewTags(event: Pick<EventRow, "site_origin">, look: EventLook, title: string, description: string): SafeHtml {
  const words = look.siteId === null ? `Photos from ${look.brand.name}` : description;
  return previewTags(title, words, lookPreview(event, look));
}

export type LookLogo = { src: string; width?: number; height?: number };

export function lookLogo(look: EventLook | null, shareToken: string): LookLogo | null {
  if (look === null) return null;
  if (look.siteId !== null) return look.theme.logo ? { src: themeFileUrl(shareToken, look.theme.logo) } : null;
  return brandLogo(look.brand);
}

export function brandLogo({ logo }: Brand): LookLogo | null {
  return logo ? { src: brandFileUrl(logo.file), width: logo.width, height: logo.height } : null;
}

// The company's icon on a page that wears its theme, or null for ours.
export function guestIcon(look: EventLook | null): string | null {
  return look && look.siteId !== null ? themeIconUrl(look.siteId, look.theme) : null;
}

// `icon` is a company's icon in place of ours.
type LayoutProps = { title: string; head?: Child; css?: string; bodyClass: string; icon?: string | null; styles?: StyleDelivery; children?: Child };

// `css` is a page's own rules; it comes after the shared styles so it wins the cascade.
export function Layout({ title, head, css, bodyClass, icon = null, styles = "linked", children }: LayoutProps) {
  const classes = bodyClass.split(" ");
  const isHostPage = classes.includes("host");
  const isMarketingPage = classes.includes("landing") || classes.includes("info");
  return (
    <>
      {raw(DOCTYPE)}
      <html lang="en">
        <head>
          <meta charset="utf-8" />
          {raw(VIEWPORT_META)}
          <meta name="referrer" content="no-referrer" />
          <title>{title}</title>
          {raw(iconLinks(icon))}
          {head}
          {isHostPage ? raw(HOST_PAGE_TRANSITION) : null}
          {styles === "inline" ? <style>{raw(styleText(stylesheet().css))}</style> : <link rel="stylesheet" href={stylesheetUrl()} />}
          {isMarketingPage ? <link rel="stylesheet" href={MARKETING_STYLESHEET_URL} /> : null}
          {css ? <style>{raw(styleText(css))}</style> : null}
        </head>
        <body class={bodyClass}>{children}</body>
      </html>
    </>
  );
}

const ENTITIES: Record<string, string> = { "&amp;": "&#38;", "&lt;": "&#60;", "&gt;": "&#62;", "&quot;": "&#34;", "&#39;": "'" };

// Hono writes `&lt;`, `hidden=""` and `<img />`; the pages have always used the numeric and short forms, and tests rely on them.
function pageSyntax(markup: string): string {
  return markup
    .replace(/&(amp|lt|gt|quot|#39);/g, (entity) => ENTITIES[entity] ?? entity)
    .replace(/ (hidden|checked|required|download|disabled|multiple|autofocus)=""/g, " $1")
    .replace(/<(meta|link|input|img|br)( [^>]*?)? ?\/>/g, "<$1$2>");
}

export function SheetHeader({ children }: { children: Child }) {
  return (
    <div class="sheet-header">
      {children}
      <button type="button" class="sheet-close cancel" aria-label="Close">
        {raw(CLOSE_ICON)}
      </button>
    </div>
  );
}

export async function renderPage(page: Child, status = 200): Promise<Response> {
  const body = await (<>{page}</>).toString();
  return new Response(pageSyntax(body), { status, headers: { "content-type": "text/html; charset=utf-8" } });
}

const BODY_MARKER = safeHtml`<!--page-body-->`;

// `connectOrigin` is another origin the page's scripts may send requests to.
// Sends everything up to the body at once so the browser can fetch styles and scripts while `body` is still being built.
export async function streamPage(layout: (children: Child) => { toString(): string | Promise<string> }, body: Promise<Child>, connectOrigin = ""): Promise<Response> {
  const shell = pageSyntax(await layout(raw(BODY_MARKER)).toString());
  const [before, after] = shell.split(BODY_MARKER) as [string, string];
  const encoder = new TextEncoder();
  const rest = body.then(async (children) => encoder.encode(pageSyntax(await (<>{children}</>).toString()) + after));
  rest.catch(() => {});
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(encoder.encode(before));
    },
    async pull(controller) {
      try {
        controller.enqueue(await rest);
        controller.close();
      } catch (error) {
        controller.error(error);
      }
    },
  });
  const policy = await contentSecurityPolicy(shell, true, connectOrigin);
  return new Response(stream, { status: 200, headers: { "content-type": "text/html; charset=utf-8", "content-security-policy": policy } });
}

// On a company's address the page wears its theme and names its app where ours would be.
export function renderAuthPage(title: string, heading: string, lead: string, content: SafeHtml, company: CompanySite | null = null, status = 200): Promise<Response> {
  const theme = company?.theme;
  const appName = company ? (theme?.appName ?? company.name) : "Photos";
  return renderPage(
    <Layout title={title} head={company && theme ? raw(themeStyle({ siteId: company.id, theme })) : undefined} bodyClass="auth">
      <p class="wordmark">{appName}</p>
      <h1>{heading}</h1>
      <p>{lead}</p>
      {raw(content)}
    </Layout>,
    status,
  );
}
