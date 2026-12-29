import { clientScriptUrl } from "../core/client-scripts";
import { ALBERT_FONT_PRELOAD, BRICOLAGE_FONT_PRELOAD, SHARE_ORIGIN, escapeHtml, previewTags, raw, safeHtml } from "../core/html";
import { Layout, renderPage } from "../core/layout";
import { eventPrice, PackPicker, START_COUNT, type Currency } from "../features/plans";
import { COMPANY_DEMO_CSS, CompanyLooks, CompanyPhone } from "./company-demo";
import { FOUND_CROWD_CSS, FoundCrowd } from "./found-crowd";
import { NearbyScripts } from "./nearby-scripts";
import { buyPack, COMPANY, ORGANISERS_DESCRIPTION, ORGANISERS_PAGE_TITLE, PERMISSION, PHOTOGRAPHER, PRIVACY, START, TOP } from "./organisers-copy";
import { ORGANISERS_CSS } from "./organisers-styles";
import { PRIVACY_CONTACT } from "./privacy";
import { CREATE_SIGN_IN } from "./signin-sheet";
import { siteBar, siteFooter } from "./site-frame";

type Visitor = { currency: Currency; isHost: boolean };

const HEAD = safeHtml`${BRICOLAGE_FONT_PRELOAD}${ALBERT_FONT_PRELOAD}<meta name="theme-color" content="#ffc81a"><meta name="description" content="${escapeHtml(ORGANISERS_DESCRIPTION)}"><link rel="canonical" href="${escapeHtml(SHARE_ORIGIN)}/organisers">${previewTags(ORGANISERS_PAGE_TITLE, ORGANISERS_DESCRIPTION)}`;

const mailAbout = (subject: string) => `mailto:${PRIVACY_CONTACT}?subject=${encodeURIComponent(subject)}`;

export function organisersPage({ currency, isHost }: Visitor): Promise<Response> {
  const createHref = isHost ? "/host/new" : CREATE_SIGN_IN;
  return renderPage(
    <Layout title={ORGANISERS_PAGE_TITLE} head={raw(HEAD)} css={ORGANISERS_CSS + FOUND_CROWD_CSS + COMPANY_DEMO_CSS} bodyClass="landing organisers">
      <header class="band on-yellow">{raw(siteBar({ isHost, current: "/organisers" }))}</header>
      <main>
        <Top createHref={createHref} />
        <Photographer />
        <Privacy />
        <Permission />
        <CompanyName />
        <BuyPack currency={currency} isHost={isHost} />
        <Start createHref={createHref} />
      </main>
      {raw(siteFooter("/organisers"))}
      <NearbyScripts />
    </Layout>,
  );
}

function Top({ createHref }: { createHref: string }) {
  return (
    <section class="org-top on-yellow">
      <div class="beside">
        <h1>{TOP.title}</h1>
        <div>
          <p>{TOP.pitch}</p>
          <a class="cta" href={createHref}>
            Create an event
          </a>
        </div>
      </div>
      <FoundCrowd picture={TOP.picture} />
      <p class="example">{TOP.example}</p>
    </section>
  );
}

function Photographer() {
  return (
    <section class="photographer on-white" aria-labelledby="photographer-title">
      <div class="beside">
        <h2 id="photographer-title">{PHOTOGRAPHER.title}</h2>
        <p>{PHOTOGRAPHER.text}</p>
      </div>
      <div class="ways">
        {PHOTOGRAPHER.ways.map(({ title, answers }) => (
          <div class="way">
            <h3>{title}</h3>
            <dl>
              {answers.map(({ who, answer }) => (
                <div>
                  <dt>{who}</dt>
                  <dd>{answer}</dd>
                </div>
              ))}
            </dl>
          </div>
        ))}
      </div>
      <div class="after">
        <p>
          {PHOTOGRAPHER.both}{" "}
          <a class="more" href="#company-site">
            {PHOTOGRAPHER.bothLink}
          </a>
        </p>
        <p>{PHOTOGRAPHER.guests}</p>
      </div>
    </section>
  );
}

function Privacy() {
  return (
    <section class="privacy on-black" aria-labelledby="privacy-title">
      <h2 id="privacy-title">{PRIVACY.title}</h2>
      <p class="intro">{PRIVACY.text}</p>
      <dl class="answers">
        {PRIVACY.answers.map(({ question, answer }) => (
          <div>
            <dt>{question}</dt>
            <dd>{answer}</dd>
          </div>
        ))}
      </dl>
      <a class="more" href="/privacy">
        {PRIVACY.link}
      </a>
    </section>
  );
}

function Permission() {
  return (
    <section class="permission beside on-yellow" aria-labelledby="permission-title">
      <h2 id="permission-title">{PERMISSION.title}</h2>
      <div>
        <p>{PERMISSION.text}</p>
        <p>{PERMISSION.unsure}</p>
      </div>
    </section>
  );
}

function CompanyName() {
  const { site } = COMPANY;
  return (
    <section class="company offer on-black" aria-labelledby="company-title">
      <div class="offer-words">
        <h2 id="company-title">{COMPANY.title}</h2>
        <p>{COMPANY.text}</p>
        <CompanyLooks legend={COMPANY.legend} />
      </div>
      <CompanyPhone picture={COMPANY.picture} />
      <div class="company-site" id="company-site">
        <h3>{site.title}</h3>
        <p>{site.text}</p>
        <p class="terms">{site.terms}</p>
        <a class="cta" href={mailAbout(site.subject)}>
          {site.link}
        </a>
      </div>
    </section>
  );
}

function BuyPack({ currency, isHost }: Visitor) {
  const { title, text, link, terms } = buyPack(eventPrice(currency));
  return (
    <section class="packs offer on-white" aria-labelledby="packs-title" data-nearby-script={clientScriptUrl("pack-picker")}>
      <div class="offer-words">
        <h2 id="packs-title">{title}</h2>
        <p>{text}</p>
        <a class="more" href="/pricing">
          {link}
        </a>
        <p class="terms">{terms}</p>
      </div>
      <PackPicker currency={currency} start={START_COUNT} isSignedIn={isHost} />
    </section>
  );
}

function Start({ createHref }: { createHref: string }) {
  return (
    <section class="start beside on-yellow" aria-labelledby="start-title">
      <h2 id="start-title">{START.title}</h2>
      <div>
        <p>{START.text}</p>
        <div class="ways-in">
          <a class="cta" href={createHref}>
            Create an event
          </a>
          <a class="more" href={mailAbout(START.subject)}>
            {START.link}
          </a>
        </div>
      </div>
    </section>
  );
}
