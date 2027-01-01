import { authClient, callAccount, problemOf } from "../client.ts";
import { validEmail } from "./flow.ts";

/** Signs in with an email or a username. Gives back what went wrong, or whether it asks for a code too. */
export async function passwordSignIn(
  typed: string,
  password: string,
): Promise<{ problem: string } | { code: boolean }> {
  const name = typed.trim();
  const email = validEmail(name);
  if (!email) {
    // The server doesn't say whose username it is, so each kind of account gets its turn.
    const child = await callAccount("/child/sign-in", { username: name, password }).then(
      () => true,
      () => false,
    );
    if (child) return { code: false };
  }
  const { data, error } = email
    ? await authClient.signIn.email({ email: name, password })
    : await authClient.signIn.username({ username: name, password });
  if (error) return { problem: problemOf(error, "Couldn't sign in.") };
  return { code: !!data && "twoFactorRedirect" in data };
}
