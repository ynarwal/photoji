import { APP_NAME, SHARE_ORIGIN, escapeHtml } from "./html";
import { brandFileUrl, eventLook, lineColours, type Brand } from "./brand";
import { RADII, type SiteTheme, type Theme } from "./theme";
import { EMAIL } from "../pages/tokens";

const THUMB_SIZE = 130;
const MAX_THUMBS = 4;
const HEADING = "font-size:28px;line-height:32px;font-weight:700;letter-spacing:-0.03em;";
const LOGO_HEIGHT = 32;
const CARD_WIDTH = 600;
const WIDE_RATIO = 1.2;
const UPRIGHT_COVER_HEIGHT = 320;

// A paid company event's emails wear its theme and go out under its app name. The emails a photographer's guests get
// wear the photographer's brand on our white card, and say they came through us.
export type EmailCompany = { theme: Theme; logoUrl: string | null; photographer?: { sender: string; line: string | null } };

export type PhotoSize = { width: number; height: number };
export type EmailCover = { id: string; url: string; size: PhotoSize };

export type EmailContent = {
  // The event's name, the email's heading. Sign-in has no event and shows the wordmark.
  eventName?: string;
  company?: EmailCompany | null;
  // The event's cover photo, across the top.
  cover?: EmailCover | null;
  // Hidden line that inboxes show as the preview.
  preheader: string;
  paragraphs: string[];
  thumbUrls?: string[];
  button: { label: string; url: string };
  // A quieter link under the button, such as "Download every photo".
  secondary?: { intro: string; label: string; url: string } | null;
  unsubscribeUrl?: string;
  // A short code shown first, for typing into the page that asked.
  code?: { intro: string; digits: string };
};

type Corners = { buttonRadius: string; cardRadius: string; boxRadius: string };
type Look = Corners & { page: string; card: string; ink: string; muted: string; buttonFill: string; buttonText: string; sender: string };

const OUR_CORNERS: Corners = { buttonRadius: EMAIL.buttonRadius, cardRadius: EMAIL.cardRadius, boxRadius: EMAIL.boxRadius };
const OUR_LOOK: Look = { ...OUR_CORNERS, page: EMAIL.page, card: EMAIL.card, ink: EMAIL.ink, muted: EMAIL.muted, buttonFill: EMAIL.ink, buttonText: EMAIL.card, sender: APP_NAME };

export function emailCompany(event: { site_theme: SiteTheme | null; site_origin: string | null }): EmailCompany | null {
  const theme = event.site_theme?.theme;
  if (!theme) return null;
  const origin = event.site_origin;
  // The logo alone on the company's address: an email can't send a protected event's cookies.
  const logoUrl = theme.logo !== null && origin !== null ? `${origin}/theme/${theme.logo}` : null;
  return { theme, logoUrl };
}

function emailBrand(brand: Brand | null): EmailCompany | null {
  const look = eventLook({ site_theme: null, brand });
  if (!look || !brand) return null;
  const logoUrl = brand.logo ? `${SHARE_ORIGIN}${brandFileUrl(brand.logo.file)}` : null;
  return { theme: look.theme, logoUrl, photographer: { sender: `${brand.name} via ${APP_NAME}`, line: lineColours(look)?.light ?? null } };
}

export function guestEmailLook(event: { site_theme: SiteTheme | null; site_origin: string | null; brand: Brand | null }): EmailCompany | null {
  return emailCompany(event) ?? emailBrand(event.brand);
}

function companyLook({ theme, photographer }: EmailCompany): Look {
  const { background, text, mutedText, brand, onBrand } = theme.colours.light;
  const card = photographer ? OUR_LOOK.card : background;
  const { button, control, sheet } = RADII[theme.corners];
  const corners = photographer ? OUR_CORNERS : { buttonRadius: button, cardRadius: sheet, boxRadius: control };
  return { ...corners, page: background, card, ink: text, muted: mutedText, buttonFill: brand, buttonText: onBrand, sender: photographer?.sender ?? theme.appName };
}

function paragraph(text: string, look: Look): string {
  return `<tr><td style="padding:0 24px 16px 24px;font-family:${EMAIL.font};font-size:16px;line-height:24px;color:${look.ink};">${escapeHtml(text)}</td></tr>`;
}

const CELL_PERCENT = 100 / MAX_THUMBS;
const ROW_WIDTH = MAX_THUMBS * THUMB_SIZE + (MAX_THUMBS - 1) * 2;

function thumbRow(urls: string[], eventName: string): string {
  const alt = escapeHtml(`Photo from ${eventName}`);
  const cells = urls
    .slice(0, MAX_THUMBS)
    .map((url, i) => {
      const gap = i === 0 ? "" : "padding-left:2px;";
      return `<td width="${CELL_PERCENT}%" style="${gap}width:${CELL_PERCENT}%;font-size:0;line-height:0;"><img src="${escapeHtml(url)}" width="${THUMB_SIZE}" height="${THUMB_SIZE}" alt="${alt}" style="display:block;width:100%;max-width:${THUMB_SIZE}px;height:auto;aspect-ratio:1;object-fit:cover;border:0;"></td>`;
    })
    .join("");
  return `<tr><td style="padding:0 24px 24px 24px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:${ROW_WIDTH}px;table-layout:fixed;"><tr>${cells}</tr></table></td></tr>`;
}

function buttonRow(label: string, url: string, look: Look): string {
  const { buttonFill, buttonText, buttonRadius } = look;
  const link = `<a href="${escapeHtml(url)}" style="display:inline-block;padding:14px 28px;border-radius:${buttonRadius};background:${buttonFill};color:${buttonText};font-family:${EMAIL.font};font-size:16px;font-weight:600;line-height:20px;text-decoration:none;">${escapeHtml(label)}</a>`;
  return `<tr><td style="padding:0 24px 24px 24px;"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td bgcolor="${buttonFill}" style="border-radius:${buttonRadius};">${link}</td></tr></table></td></tr>`;
}

function headingRow(name: string): string {
  return `<tr><td style="padding:24px 24px 0 24px;font-family:${EMAIL.font};${HEADING}color:${EMAIL.ink};">${name}</td></tr>`;
}

// The size goes in attributes as well as styles, because Outlook ignores the styles and Gmail can't crop.
function coverBox({ width, height }: PhotoSize): PhotoSize {
  const isWide = width >= height * WIDE_RATIO;
  if (isWide) return { width: CARD_WIDTH, height: Math.max(1, Math.round((CARD_WIDTH * height) / width)) };
  return { width: Math.max(1, Math.round((UPRIGHT_COVER_HEIGHT * width) / height)), height: UPRIGHT_COVER_HEIGHT };
}

function innerTopCorners({ cardRadius }: Look): string {
  const radius = Math.max(0, parseInt(cardRadius, 10) - 1);
  return `border-radius:${radius}px ${radius}px 0 0;`;
}

function coverRow({ url, size }: EmailCover, eventName: string, look: Look): string {
  const { width, height } = coverBox(size);
  const corners = innerTopCorners(look);
  const pictureCorners = width === CARD_WIDTH ? corners : "";
  const alt = escapeHtml(`Cover photo of ${eventName}`);
  return `<tr><td align="center" bgcolor="${EMAIL.hairline}" style="background:${EMAIL.hairline};${corners}"><img src="${escapeHtml(url)}" width="${width}" height="${height}" alt="${alt}" style="display:block;width:100%;max-width:${width}px;height:auto;margin:0 auto;border:0;${pictureCorners}font-family:${EMAIL.font};font-size:16px;line-height:24px;color:${EMAIL.muted};"></td></tr>`;
}

function codeRow({ intro, digits }: NonNullable<EmailContent["code"]>, look: Look): string {
  const digitsCell = `<td style="padding:12px 16px;font-family:${EMAIL.font};font-size:32px;line-height:40px;font-weight:600;letter-spacing:4px;color:${look.ink};-webkit-user-select:all;user-select:all;">${escapeHtml(digits)}</td>`;
  const box = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;background:${look.page};border:1px solid ${EMAIL.hairline};border-radius:${look.boxRadius};"><tr>${digitsCell}</tr></table>`;
  return `<tr><td style="padding:0 24px 24px 24px;font-family:${EMAIL.font};font-size:16px;line-height:24px;color:${look.ink};"><div style="margin:0 0 8px 0;">${escapeHtml(intro)}</div>${box}</td></tr>`;
}

// A filled header takes the brand colour, as on the company's pages, and so does an image one, without its image; a
// ruled one sits on the background over a brand line.
function companyBand(company: EmailCompany, name: string, isFirst: boolean): string {
  const { theme, logoUrl, photographer } = company;
  const { text, brand, onBrand } = theme.colours.light;
  const isFilled = theme.header !== "rule";
  const look = companyLook(company);
  const fill = isFilled ? brand : look.card;
  const corners = isFirst ? innerTopCorners(look) : "";
  const ink = isFilled ? onBrand : text;
  const line = photographer ? photographer.line : brand;
  const rule = isFilled || line === null ? "" : `border-bottom:4px solid ${line};`;
  const appName = escapeHtml(theme.appName);
  const mark = logoUrl
    ? `<img src="${escapeHtml(logoUrl)}" height="${LOGO_HEIGHT}" alt="${appName}" style="display:block;height:${LOGO_HEIGHT}px;width:auto;max-width:240px;margin:0 0 12px 0;border:0;">`
    : `<div style="margin:0 0 8px 0;font-size:15px;line-height:20px;letter-spacing:0;">${appName}</div>`;
  return `<tr><td bgcolor="${fill}" style="background:${fill};padding:24px;${rule}${corners}font-family:${EMAIL.font};${HEADING}color:${ink};">${mark}${name}</td></tr>`;
}

export function emailHtml(content: EmailContent): string {
  const { company } = content;
  const look = company ? companyLook(company) : OUR_LOOK;
  const name = escapeHtml(content.eventName ?? look.sender);
  const band = company ? companyBand(company, name, !content.cover) : headingRow(name);
  const cover = content.cover ? coverRow(content.cover, content.eventName ?? look.sender, look) : "";
  const preheader = `<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;mso-hide:all;">${escapeHtml(content.preheader)}</div>`;
  const rows = content.paragraphs.map((text) => paragraph(text, look)).join("");
  const thumbs = content.thumbUrls && content.thumbUrls.length > 0 ? thumbRow(content.thumbUrls, content.eventName ?? look.sender) : "";
  const secondary = content.secondary
    ? `<tr><td style="padding:0 24px 24px 24px;font-family:${EMAIL.font};font-size:16px;line-height:24px;color:${look.ink};">${escapeHtml(content.secondary.intro)} <a href="${escapeHtml(content.secondary.url)}" style="color:${look.ink};text-decoration:underline;">${escapeHtml(content.secondary.label)}</a></td></tr>`
    : "";
  const code = content.code ? codeRow(content.code, look) : "";
  const unsubscribe = content.unsubscribeUrl
    ? ` <a href="${escapeHtml(content.unsubscribeUrl)}" style="color:${look.muted};">Unsubscribe</a>`
    : "";
  const footer = `<tr><td style="padding:16px 24px;border-top:1px solid ${EMAIL.hairline};font-family:${EMAIL.font};font-size:13px;line-height:20px;color:${look.muted};">Sent by ${escapeHtml(look.sender)}.${unsubscribe}</td></tr>`;
  const card = `<table role="presentation" width="${CARD_WIDTH}" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:${CARD_WIDTH}px;background:${look.card};border:1px solid ${EMAIL.hairline};border-radius:${look.cardRadius};">${cover}${band}<tr><td height="16" style="height:16px;font-size:0;line-height:0;">&nbsp;</td></tr>${code}${rows}${thumbs}${buttonRow(content.button.label, content.button.url, look)}${secondary}${footer}</table>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>${name}</title></head><body style="margin:0;padding:0;background:${look.page};">${preheader}<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td align="center" style="padding:24px 12px;">${card}</td></tr></table></body></html>`;
}

export function emailText(content: EmailContent): string {
  const parts = content.code ? [`${content.code.intro} ${content.code.digits}`] : [];
  parts.push(...content.paragraphs, `${content.button.label}:\n${content.button.url}`);
  if (content.secondary) parts.push(`${content.secondary.intro}\n${content.secondary.url}`);
  if (content.unsubscribeUrl) parts.push(`Unsubscribe:\n${content.unsubscribeUrl}`);
  return parts.join("\n\n");
}

export const FROM_ADDRESS = EMAIL_FROM;

// A display name with a comma, quote or other special character would split or break the header unless it is quoted.
const PLAIN_DISPLAY_NAME = /^[A-Za-z0-9 !#$%&'*+/=?^_`{|}~-]+$/;

export function fromName(appName: string): string {
  const name = PLAIN_DISPLAY_NAME.test(appName) ? appName : `"${appName.replace(/["\\]/g, "\\$&")}"`;
  return `${name} <${FROM_ADDRESS}>`;
}

export function emailBody(content: EmailContent): { text: string; html: string; from: string } {
  const from = content.company ? fromName(companyLook(content.company).sender) : FROM_ADDRESS;
  return { text: emailText(content), html: emailHtml(content), from };
}
export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Too short drops real sends; Resend usually answers in well under a second.
export const EMAIL_TIMEOUT_MS = 10_000;

export type EmailKind =
  | "sign-in"
  | "invite"
  | "download-link"
  | "expiry-warning"
  | "digest"
  | "recap"
  | "host-summary"
  | "photo-limit"
  | "event-refunded"
  | "studio-started"
  | "studio-payment-failed"
  | "studio-ended"
  | "studio-storage-near"
  | "studio-storage-full"
  | "flagged-photo"
  | "lead"
  | "feedback";

export type EmailMessage = {
  from?: string;
  to: string | string[];
  subject: string;
  text: string;
  html?: string;
  reply_to?: string;
  headers?: Record<string, string>;
};

// Returns false when Resend says no or doesn't answer in time. Any other error is logged and thrown,
// so each caller keeps its own policy. The log has the kind and status only, never the address.
export function sendEmail(env: Env, kind: EmailKind, message: EmailMessage, timeoutMs = EMAIL_TIMEOUT_MS): Promise<boolean> {
  return postToResend(env, kind, "https://api.resend.com/emails", { from: FROM_ADDRESS, ...message }, timeoutMs);
}

// Up to 100 emails in one request, so a long guest list doesn't run into Resend's limit on requests a second.
// Resend sends all of them or none.
export function sendEmails(env: Env, kind: EmailKind, messages: EmailMessage[], timeoutMs = EMAIL_TIMEOUT_MS): Promise<boolean> {
  const batch = messages.map((message) => ({ from: FROM_ADDRESS, ...message }));
  return postToResend(env, kind, "https://api.resend.com/emails/batch", batch, timeoutMs);
}

async function postToResend(env: Env, kind: EmailKind, url: string, body: unknown, timeoutMs: number): Promise<boolean> {
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (response.ok) return true;
    console.error(`email ${kind} failed: status ${response.status}`);
    return false;
  } catch (error) {
    const isTimeout = error instanceof Error && error.name === "TimeoutError";
    if (isTimeout) {
      console.error(`email ${kind} failed: timed out after ${timeoutMs} ms`);
      return false;
    }
    console.error(`email ${kind} failed: ${error instanceof Error ? error.message : "unknown error"}`);
    throw error;
  }
}
