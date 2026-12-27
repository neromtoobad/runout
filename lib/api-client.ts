/** Calls our own API from the browser and turns failures into readable errors. */
export async function api<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch(path, {
    method: body ? "POST" : "GET",
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const result = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) throw new Error(result.error ?? "That did not work. Try again.");
  return result;
}

export const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));
