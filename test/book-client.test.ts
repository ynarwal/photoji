import { describe, expect, it } from "vitest";
import { readAnswer } from "../src/features/leads/client/_book";

const refusal = (status: number | null, body: unknown = null) => {
  const answer = readAnswer(status, body);
  return answer.kind === "refused" ? answer.refusal : null;
};

describe("the answer to a booking request", () => {
  it("is sent only when the server took it", () => {
    expect(readAnswer(204, null)).toEqual({ kind: "sent" });
    expect(readAnswer(200, null).kind).toBe("refused");
  });

  it("repeats the server's reason, beside the field it is about", () => {
    expect(refusal(400, { field: "contact", error: "Check it." })).toEqual({ field: "contact", error: "Check it." });
    expect(refusal(429, { field: null, error: "Too many." })).toEqual({ field: null, error: "Too many." });
    expect(refusal(400, { field: "other", error: "Check it." })).toEqual({ field: null, error: "Check it." });
    expect(refusal(400, { error: "Check it." })).toEqual({ field: null, error: "Check it." });
  });

  it("says what to do when there is no signal, or an answer with no reason", () => {
    expect(refusal(null)?.error).toContain("Check your signal");
    for (const body of [null, "Password required.", {}, { error: 7 }]) expect(refusal(401, body)?.error).toContain("Reload the page");
  });
});
