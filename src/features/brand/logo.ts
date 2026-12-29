import { readImageHeader, type ImageHeader } from "../../core/image-header";
import type { Parsed } from "../../core/brand";

export const LOGO_BOX = { width: 600, height: 240 } as const;
export const LOGO_MAX_BYTES = 60_000;
export const CARD_SIZE = { width: 1200, height: 630 } as const;
export const CARD_MAX_BYTES = 200_000;
export const UPLOAD_MAX_BYTES = LOGO_MAX_BYTES + CARD_MAX_BYTES + 20_000;

type LogoType = "png" | "jpeg";
export type LogoUpload = {
  readonly logo: { readonly bytes: Uint8Array; readonly type: LogoType; readonly width: number; readonly height: number };
  readonly card: { readonly bytes: Uint8Array };
};

const REFUSED = "That logo didn’t come through properly. Choose it again.";

function isLogoType(type: ImageHeader["type"]): type is LogoType {
  return type === "png" || type === "jpeg";
}

export function parseLogoUpload(logo: Uint8Array, card: Uint8Array): Parsed<LogoUpload> {
  const refused = { ok: false, error: REFUSED } as const;
  if (logo.length > LOGO_MAX_BYTES || card.length > CARD_MAX_BYTES) return refused;
  const logoHeader = readImageHeader(logo);
  const cardHeader = readImageHeader(card);
  if (!logoHeader || !cardHeader || !isLogoType(logoHeader.type)) return refused;
  const { type, width, height } = logoHeader;
  const fitsBox = width >= 1 && height >= 1 && width <= LOGO_BOX.width && height <= LOGO_BOX.height;
  const isCard = cardHeader.type === "jpeg" && cardHeader.width === CARD_SIZE.width && cardHeader.height === CARD_SIZE.height;
  if (!fitsBox || !isCard) return refused;
  return { ok: true, value: { logo: { bytes: logo, type, width, height }, card: { bytes: card } } };
}
