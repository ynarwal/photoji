export const PRICING_CSS = `
.landing main > .price-top { padding-top: clamp(24px, 4vw, 64px); }
.price-top > p, .price-packs p { font: 500 clamp(18px, 1.5vw, 22px)/1.45 var(--font); }
.price-plans { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); column-gap: clamp(28px, 5vw, 88px); }
.price-plans.three-plans { grid-template-columns: repeat(3, minmax(0, 1fr)); }
.price-includes .lists { display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 7fr); gap: 56px clamp(28px, 5vw, 88px); margin-top: clamp(40px, 5vw, 80px); }
.price-includes ul { margin: 20px 0 0; padding: 0; list-style: none; }
.price-includes li { padding: 16px 0; border-top: 1px solid var(--hairline-strong); }
.paid-events li { display: grid; grid-template-columns: 11rem minmax(0, 1fr); gap: 4px 20px; }
.paid-events b { color: var(--yellow); font-weight: 600; }
.paid-events span { color: var(--muted); }
.answers h3 { font-size: 24px; }
.answers p { max-width: 36rem; margin-top: 12px; color: var(--muted); }
.price-packs .more { margin-top: 16px; }
.price-questions .answers { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 48px clamp(28px, 5vw, 88px); margin-top: clamp(40px, 5vw, 80px); }
@media (max-width: 860px) {
  .price-plans.three-plans { grid-template-columns: minmax(0, 1fr); }
}
@media (max-width: 760px) {
  :is(.price-plans, .price-includes .lists, .price-questions .answers) { grid-template-columns: minmax(0, 1fr); }
  .paid-events li { grid-template-columns: minmax(0, 1fr); }
}
`;
