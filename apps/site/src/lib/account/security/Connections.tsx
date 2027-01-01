import { Button } from "@sprocket/ui/chrome/button";
import { FieldError } from "@sprocket/ui/chrome/field";
import { useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { authClient, problemOf, type Provider } from "../client.ts";
import { PROVIDERS } from "../providers.ts";

const PAGE = "/dashboard/account";

/** What the server puts in the address when connecting didn't work. */
const PROBLEMS: Record<string, string> = {
  account_already_linked_to_different_user:
    "That account is connected to another Sprocket account. Disconnect it there first.",
  access_denied: "Connecting was canceled.",
};

/** Google and GitHub, as ways to sign in to this account. */
export function Connections({
  connected,
  providers,
  error,
}: {
  connected: { id: string; provider: Provider }[];
  /** The ones that are set up. */
  providers: Provider[];
  error?: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(
    error && (PROBLEMS[error] ?? "Couldn't connect the account. Try again."),
  );

  async function connect(provider: Provider) {
    setBusy(true);
    setProblem(undefined);
    const { error } = await authClient.linkSocial({
      provider,
      callbackURL: `${PAGE}#security`,
      errorCallbackURL: PAGE,
    });
    if (!error) return;
    setProblem(problemOf(error, "Couldn't connect the account. Try again."));
    setBusy(false);
  }

  async function disconnect(accountId: string) {
    setBusy(true);
    const { error } = await authClient.unlinkAccount({ accountId });
    setProblem(error ? problemOf(error, "Couldn't disconnect the account.") : undefined);
    if (!error) await router.invalidate();
    setBusy(false);
  }

  if (!providers.length) return null;
  return (
    <div className="grid gap-3 p-4">
      {providers.map((provider) => {
        const { name, Icon } = PROVIDERS[provider];
        const found = connected.find((account) => account.provider === provider);
        return (
          <div key={provider} className="flex flex-wrap items-center justify-between gap-2">
            <span className="flex items-center gap-2 text-sm font-medium">
              <Icon className="size-4" />
              {name}
            </span>
            {found ? (
              <Button
                variant="ghost"
                disabled={busy}
                confirm={{
                  title: `Disconnect ${name}?`,
                  description: "You can still sign in the other ways.",
                  action: "Disconnect",
                }}
                onClick={() => void disconnect(found.id)}
              >
                Disconnect
              </Button>
            ) : (
              <Button variant="outline" disabled={busy} onClick={() => void connect(provider)}>
                Connect
              </Button>
            )}
          </div>
        );
      })}
      <FieldError className="text-sm">{problem}</FieldError>
    </div>
  );
}
