import { authClient, type Provider } from "../client.ts";

/** This page without an earlier try's error, for coming back from another site. */
const here = () => location.href.replace(/[?&]error=[^&]*/, "");

/** Someone new sees the rules first. Then this page goes on, as it does for anyone who's signed in. */
const welcomePage = () => `/welcome?next=${encodeURIComponent(here())}`;
export const welcome = () => location.assign(welcomePage());

const back = () => ({ callbackURL: here(), errorCallbackURL: here() });

export async function socialSignIn(provider: Provider): Promise<string | void> {
  const { error } = await authClient.signIn.social({
    provider,
    ...back(),
    newUserCallbackURL: welcomePage(),
  });
  if (error) return error.message ?? "Couldn't sign in.";
}

/** An organization's verified domain signs in through its identity provider (ADR 0049). False when the email has none. */
export async function organizationSignIn(email: string): Promise<boolean> {
  const { data } = await authClient.signIn.sso({ email, ...back() });
  return !!data?.url;
}
