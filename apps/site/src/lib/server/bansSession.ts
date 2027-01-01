import { APIError } from "better-auth/api";
import { auth } from "./auth.ts";
import { activeBan } from "./bans.ts";

/** Who is signed in, banned or not, and the ban they have. */
export async function sessionAndBan(request: Request) {
  const session = await auth().api.getSession({ headers: request.headers });
  const ban = session && (await activeBan((await auth().$context).adapter, session.user.id));
  return { session, ban };
}

/** What staff did about someone, or why the server refused it. */
export async function orProblem<T>(done: Promise<T>): Promise<{ did: T } | { problem: string }> {
  try {
    return { did: await done };
  } catch (error) {
    if (error instanceof APIError) return { problem: error.message || "Something went wrong." };
    throw error;
  }
}
