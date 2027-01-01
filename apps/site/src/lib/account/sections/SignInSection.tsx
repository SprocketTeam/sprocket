import { useRouter } from "@tanstack/react-router";
import type { ComponentProps } from "react";
import { ErrorNotice } from "#lib/ErrorNotice.tsx";
import { Section } from "../Section.tsx";
import type { Provider } from "../client.ts";
import { Connections } from "../security/Connections.tsx";
import { Email } from "../security/Email.tsx";
import { Passkeys } from "../security/Passkeys.tsx";
import { Password } from "../security/Password.tsx";
import { TwoFactor } from "../security/TwoFactor.tsx";
import { UsernameSwitch } from "../security/UsernameSwitch.tsx";

export function SignInSection({
  email,
  emailVerified,
  emailManagedBy,
  child,
  usernameSignIn,
  usernameOffBy,
  security,
  providers,
  linkError,
  failed,
}: {
  email: string;
  emailVerified: boolean;
  /** The organization that the email belongs to. */
  emailManagedBy: string | null;
  child: boolean;
  usernameSignIn: boolean;
  usernameOffBy: string | null;
  /** Null when it didn't load. */
  security: {
    passwordId: string | null;
    /** How many other ways they can sign in. */
    others: number;
    twoFactor: boolean;
    connected: { id: string; provider: Provider }[];
    passkeys: ComponentProps<typeof Passkeys>["passkeys"];
  } | null;
  providers: Provider[];
  /** Why connecting Google or GitHub didn't work. */
  linkError?: string;
  /** The error's id. */
  failed?: string;
}) {
  const router = useRouter();
  return (
    <Section id="security" title="Sign-in">
      {security ? (
        <div className="divide-y divide-border rounded-xl bg-card">
          {!child && <Email email={email} verified={emailVerified} managedBy={emailManagedBy} />}
          <Password
            email={email}
            accountId={security.passwordId}
            removable={security.others > 0 && !security.twoFactor}
          />
          <UsernameSwitch
            on={usernameSignIn}
            child={child}
            hasPassword={security.passwordId !== null}
            offBy={usernameOffBy}
          />
          {!child && (
            <>
              <Connections
                key={linkError}
                connected={security.connected}
                providers={providers}
                error={linkError}
              />
              <Passkeys passkeys={security.passkeys} />
              <TwoFactor enabled={security.twoFactor} hasPassword={security.passwordId !== null} />
            </>
          )}
        </div>
      ) : (
        <ErrorNotice
          title="Couldn't load how you sign in"
          id={failed}
          onRetry={() => void router.invalidate()}
        />
      )}
    </Section>
  );
}
