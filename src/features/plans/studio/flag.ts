export const STUDIO_PATH = "/host/studio";

export function isStudioOn(env: Env): boolean {
  return env.FEATURE_FLAG_STUDIO === "on";
}
