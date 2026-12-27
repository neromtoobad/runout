/** Small helpers shared by the API routes. */
export class BadRequest extends Error {}

export const appUrl = () => (process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "");

/** Runs a route and turns errors into short JSON messages. */
export async function answer(work: () => Promise<unknown>, headers?: HeadersInit): Promise<Response> {
  try {
    return Response.json(await work(), { headers });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Something went wrong.";
    return Response.json({ error: message }, { status: error instanceof BadRequest ? 400 : 502 });
  }
}
