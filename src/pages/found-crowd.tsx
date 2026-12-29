import { raw } from "../core/html";
import { CROWD, placeOf } from "../drawn/crowd";
import { drawingUrl } from "../drawn/files";
import { aroundFace, loopMark } from "../drawn/loop";

const PHONE = { width: 256, height: 440, frame: 9, words: 92, corner: 26 };
const FACE_FROM_TOP = 232;

const FOUND = [
  { row: 1, seat: 2, photos: 12 },
  { row: 2, seat: 3, photos: 4 },
  { row: 1, seat: 7, photos: 9 },
  { row: 2, seat: 7, photos: 17 },
  { row: 1, seat: 12, photos: 6 },
].map(({ row, seat, photos }) => {
  const face = placeOf(row, seat);
  return { face, photos, left: face.x - PHONE.width / 2, top: face.y - FACE_FROM_TOP };
});
type Found = (typeof FOUND)[number];

const HIGHEST = Math.max(...FOUND.map(({ top }) => -top));
const ACROSS = FOUND.map(({ face }) => face.x);
const MIDDLE = (Math.min(...ACROSS) + Math.max(...ACROSS)) / 2;
const MIDDLE_ON_PHONES = placeOf(2, 7).x;
const share = (length: number, of = CROWD.width) => `${Math.round((length / of) * 10000) / 100}%`;
const wide = (length: number) => `${Math.round((length / CROWD.width) * 10000) / 100}cqw`;

function windowIn({ left, top }: Found): string {
  const { width, height, frame, words, corner } = PHONE;
  const inset = frame / 2;
  const right = left + width - inset;
  const bottom = top + height - inset;
  const from = { x: left + inset, y: top + frame + words - inset };
  return `M${from.x} ${from.y}H${right}V${bottom - corner}a${corner} ${corner} 0 0 1-${corner} ${corner}H${from.x + corner}a${corner} ${corner} 0 0 1-${corner}-${corner}z`;
}

const SHADE = `M0 0H${CROWD.width}V${CROWD.height}H0z${FOUND.map(windowIn).join("")}`;

export const FOUND_CROWD_CSS = `
.everyone { --scene: clamp(1300px, 130vw, max(120vw, 2496px)); position: relative; padding-top: calc(var(--scene) * ${HIGHEST / CROWD.width}); background: var(--black); overflow: hidden; }
.everyone::before { content: ""; position: absolute; inset: 0 0 auto; height: calc(var(--scene) * ${HIGHEST / CROWD.width}); background: var(--yellow); }
.scene { container-type: inline-size; position: relative; left: 50%; width: var(--scene); aspect-ratio: ${CROWD.width} / ${CROWD.height}; margin-left: calc(var(--scene) * -${MIDDLE / CROWD.width}); }
.scene > :is(img, .shade) { position: absolute; inset: 0; width: 100%; height: 100%; }
.shade path { fill: var(--black); fill-rule: evenodd; opacity: 0.66; }
.scene .loop path { stroke: var(--yellow); }
.held { position: absolute; box-sizing: border-box; width: ${share(PHONE.width)}; height: ${share(PHONE.height, CROWD.height)}; border: ${wide(PHONE.frame)} solid var(--on-yellow); border-radius: ${wide(PHONE.corner + PHONE.frame)}; box-shadow: 0 0 0 1px rgb(255 255 255 / 0.18); overflow: hidden; }
.held div { box-sizing: border-box; height: ${wide(PHONE.words)}; padding: ${wide(15)} ${wide(14)} 0; background: #ffffff; color: var(--on-yellow); }
.landing .held p { font: 400 ${wide(17)}/1.3 var(--font); white-space: nowrap; }
.landing .held .there { margin-bottom: ${wide(5)}; font: 700 ${wide(31)}/1 var(--font-head); letter-spacing: -0.04em; }
@media (max-width: 760px) { .scene { margin-left: calc(var(--scene) * -${MIDDLE_ON_PHONES / CROWD.width}); } }
@media (prefers-reduced-motion: no-preference) {
  .scene .loop path { animation: find-her 700ms cubic-bezier(0.6, 0.1, 0.25, 1) backwards; }
  ${FOUND.map((_, i) => `.scene .loop:nth-of-type(${i + 2}) path { animation-delay: ${500 + i * 260}ms; }`).join("\n  ")}
}
`;

export function FoundCrowd({ picture }: { picture: string }) {
  return (
    <div class="everyone">
      <p class="visually-hidden">{picture}</p>
      <div class="scene" aria-hidden="true">
        <img src={drawingUrl("crowd")} alt="" width={CROWD.width} height={CROWD.height} loading="lazy" decoding="async" />
        <svg class="shade" viewBox={`0 0 ${CROWD.width} ${CROWD.height}`}>
          <path d={SHADE} />
        </svg>
        {FOUND.map(({ face }, i) => raw(loopMark({ on: CROWD, around: aroundFace(face), thickness: 7, shape: i })))}
        {FOUND.map(({ photos, left, top }) => (
          <div class="held" style={`left:${share(left)};top:${share(top, CROWD.height)}`}>
            <div>
              <p class="there">There you are.</p>
              <p>You’re in {photos} photos</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
