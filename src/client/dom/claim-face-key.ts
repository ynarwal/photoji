export async function claimFaceKey(eventId: number, keyId: string): Promise<string | null> {
  const response = await fetch(`/host/events/${eventId}/face-key`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ keyId }) }).catch(() => null);
  if (!response?.ok) return null;
  const answer: unknown = await response.json().catch(() => null);
  const isAnswer = typeof answer === "object" && answer !== null && "keyId" in answer && typeof answer.keyId === "string";
  return isAnswer ? String(answer.keyId) : null;
}
