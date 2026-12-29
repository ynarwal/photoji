import type { Feature } from "../../core/feature";
import { routes } from "./routes";

export { SAMPLE_KINDS, SAMPLE_PHOTOS, SAMPLES, parseSampleKind } from "./sample-kinds";
export type { SampleKind } from "./sample-kinds";
export { demoPath, sampleThumbUrl } from "./views";

export const demo: Feature = {
  name: "demo",
  basePath: "/",
  routes,
};
