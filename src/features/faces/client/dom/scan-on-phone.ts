import { shareWork, type Helper } from "../_share-work";
import { CheckerStopped, type FaceChecker } from "./face-checker";

export type Scan = {
  token: string;
  ids: readonly string[];
  faces: Float32Array[];
  checkers: readonly [FaceChecker, FaceChecker];
  firstReady(): Promise<unknown>;
  isCurrent(): boolean;
  onScore(id: string, score: number | null): void;
};

// The second checker starts late on purpose: by then the models are saved on the phone, so they download once.
export async function scanOnPhone({ token, ids, faces, checkers: [first, second], firstReady, isCurrent, onScore }: Scan): Promise<void> {
  const helper = (checker: FaceChecker, getReady: () => Promise<unknown>): Helper => {
    let ready: Promise<unknown> | null = null;
    return async (id) => {
      if (!isCurrent()) return "stopped";
      try {
        ready ??= getReady();
        await ready;
        const { score } = await checker.checkPhoto(`/e/${token}/photos/${id}`);
        onScore(id, score);
      } catch (error) {
        if (error instanceof CheckerStopped || !isCurrent()) return "stopped";
        onScore(id, null);
      }
      return "checked";
    };
  };
  const secondReady = () => firstReady().then(() => second.useFaces(faces));
  await shareWork([...ids], [helper(first, firstReady), helper(second, secondReady)]);
}
