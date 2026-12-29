import { drawingUrl } from "../drawn/files";

const LOOKS = [
  { id: "harbour", name: "Harbour Hall", colour: "#0f4c5c" },
  { id: "northside", name: "Northside Events", colour: "#7a1f3d" },
  { id: "field", name: "Field Day", colour: "#2f6b2f" },
];

const wornLooks = LOOKS.map(({ id, colour }) => {
  const picked = `.company:has(input[value="${id}"]:checked)`;
  return `${picked} .company-phone { --worn: ${colour}; }
${picked} .worn.of-${id} { display: inline; }`;
}).join("\n");

export const COMPANY_DEMO_CSS = `
.organisers .looks { min-width: 0; margin: 32px 0 0; padding: 0; border: 0; }
.organisers .looks legend { margin: 0 0 var(--space-sm); padding: 0; color: var(--fg); font: 600 16px/1.4 var(--font); }
.organisers .looks label { position: relative; display: inline-flex; align-items: center; gap: 10px; min-height: 48px; margin: 0 8px 8px 0; padding: 0 18px 0 12px; border: 1px solid var(--hairline-strong); border-radius: var(--radius-pill); color: var(--fg); font: 500 16px/1 var(--font); cursor: pointer; }
.organisers .looks input { position: absolute; inset: 0; width: 100%; height: 100%; min-height: 0; margin: 0; opacity: 0; cursor: pointer; }
.organisers .looks i { width: 22px; height: 22px; border-radius: 50%; box-shadow: 0 0 0 1px var(--hairline-strong); }
.organisers .looks label:has(:checked) { border-color: transparent; box-shadow: 0 0 0 2px var(--fg); }
.organisers .looks label:has(:focus-visible) { outline: 2px solid var(--fg); outline-offset: 4px; }
.company-phone { grid-area: 1 / 2 / 3; align-self: center; justify-self: center; width: min(100%, 380px); }
.company-phone .screen { border-bottom: 3.4cqw solid var(--on-yellow); border-radius: 15cqw; box-shadow: 0 0 0 1px rgb(255 255 255 / 0.2); color: var(--on-yellow); }
.company-phone .line { height: 2.4cqw; margin: 0 -5.6cqw; background: var(--worn); }
.landing .company-phone .key { background: var(--worn); }
.landing .company-phone .hint { color: var(--muted-light); }
.company-phone .worn { display: none; }
@media (max-width: 1000px) { .company-phone { grid-area: auto; } }
@media (prefers-reduced-motion: no-preference) { .company-phone :is(.line, .key) { transition: background var(--dur-slow) var(--ease); } }
${wornLooks}
`;

export function CompanyLooks({ legend }: { legend: string }) {
  return (
    <fieldset class="looks">
      <legend>{legend}</legend>
      {LOOKS.map(({ id, name, colour }, i) => (
        <label>
          <input type="radio" name="look" value={id} checked={i === 0} autocomplete="off" />
          <i style={`background: ${colour}`}></i>
          {name}
        </label>
      ))}
    </fieldset>
  );
}

export function CompanyPhone({ picture }: { picture: string }) {
  return (
    <div class="phone company-phone">
      <p class="visually-hidden">{picture}</p>
      <div class="screen find" aria-hidden="true">
        <i class="line"></i>
        <p class="studio">
          {LOOKS.map(({ id, name }) => (
            <b class={`worn of-${id}`}>{name}</b>
          ))}
        </p>
        <p class="big">Find your photos</p>
        <div class="crowd">
          <img src={drawingUrl("crowd")} alt="" loading="lazy" decoding="async" />
        </div>
        <p class="hint">The selfie never leaves your phone.</p>
        <p class="key">Take a selfie</p>
        <p class="quiet">Browse the gallery</p>
      </div>
    </div>
  );
}
