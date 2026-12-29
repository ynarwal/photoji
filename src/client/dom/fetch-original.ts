export function usesDirectStorage(): boolean {
  return document.getElementById("pick")?.dataset.direct === "1";
}

// Reads the original straight from R2 when that is switched on, and through the Worker when it is off or doesn't work.
export async function fetchOriginal(url: string, init?: RequestInit): Promise<Response> {
  if (!usesDirectStorage()) return fetch(url, init);
  try {
    const response = await fetch(`${url}?direct=1`, init);
    if (response.ok) return response;
    console.warn(`Reading straight from storage answered ${response.status}.`);
  } catch (error) {
    console.warn("Reading straight from storage failed.", error);
  }
  return fetch(url, init);
}
