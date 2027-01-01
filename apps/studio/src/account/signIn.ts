import { dismiss, notify } from "../editor/shell/notifications.ts";
import {
  errorText,
  openSignIn,
  signInWithBrowser,
  type SignInMode,
  type SignInReason,
} from "./client.ts";

export function signInFromDesktop(mode?: SignInMode, reason?: SignInReason) {
  const id = notify({ title: "Finish signing in in your browser", source: "Accounts" });
  signInWithBrowser(undefined, mode, reason).then(
    () => dismiss(id),
    (e: unknown) => {
      dismiss(id);
      notify({
        title: "Couldn't sign in",
        detail: errorText(e, "Something went wrong."),
        kind: "error",
        source: "Accounts",
      });
    },
  );
}

/** The desktop app signs in through the browser; the web opens the sign-in page. */
export const signIn = () => openSignIn("signIn");
