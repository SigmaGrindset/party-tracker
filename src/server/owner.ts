import { getAuth } from "./auth";

type Session = { user: { email: string; emailVerified: boolean } } | null;
const emailOf = (session: Session) => (session?.user.emailVerified ? session.user.email.toLowerCase() : null);

/**
 * Who is logged in, for pages. Pages can't set cookies, so this leaves the session alone.
 * Renewing it here would stop the next save from renewing the cookie.
 */
export async function ownerEmail(headers: Headers): Promise<string | null> {
  return emailOf(await getAuth().api.getSession({ headers, query: { disableRefresh: true } }));
}

const reply = (body: unknown, status: number) =>
  Response.json(body, { status, headers: { "cache-control": "private, no-store" } });

/** Runs a request for the logged-in player and keeps them logged in. work returns null when they have no character. */
export async function asOwner(
  request: Request,
  work: (email: string) => Promise<{ status: number; body: unknown } | null>,
): Promise<Response> {
  const { headers, response: session } = await getAuth().api.getSession({ headers: request.headers, returnHeaders: true });
  const email = emailOf(session);
  if (!email) return reply({ error: "Not logged in" }, 401);

  const done = await work(email);
  const response = done ? reply(done.body, done.status) : reply({ error: "No character" }, 403);
  for (const cookie of headers.getSetCookie()) response.headers.append("set-cookie", cookie);
  return response;
}

export const badRequest = { status: 400, body: { error: "Bad request" } };
