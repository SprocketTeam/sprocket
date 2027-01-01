import { FieldError } from "@sprocket/ui/chrome/field";
import { Button } from "@sprocket/ui/chrome/button";
import { useHydrated, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { callAccount, errorOf } from "../client.ts";
import { Section } from "../Section.tsx";

interface Connected {
  clientId: string;
  name: string;
  maker: string | null;
  cloud: boolean;
  since: string;
}

export function ConnectedApps({ apps }: { apps: Connected[] }) {
  const router = useRouter();
  const hydrated = useHydrated();
  const [problem, setProblem] = useState<string>();

  // The server doesn't know the visitor's time zone or language.
  const date = (since: string) =>
    hydrated
      ? new Date(since).toLocaleDateString()
      : new Date(since).toLocaleDateString("en-US", { timeZone: "UTC" });

  async function disconnect(clientId: string) {
    setProblem(undefined);
    try {
      await callAccount("/apps/disconnect", { clientId });
      await router.invalidate();
    } catch (error) {
      setProblem(errorOf(error, "Couldn't disconnect the app."));
    }
  }

  return (
    <Section title="Connected apps" description="Apps you signed in to with your Sprocket account.">
      <ul className="divide-y rounded-xl bg-card">
        {apps.map((app) => (
          <li key={app.clientId} className="flex items-center justify-between gap-4 px-4 py-3">
            <div className="grid min-w-0 text-sm">
              <span className="truncate font-medium">{app.name}</span>
              <span className="text-muted-fg">
                {app.maker && `Made by @${app.maker}. `}
                Can see your username
                {app.cloud ? " and use your cloud variables in this app" : ""}. Since{" "}
                {date(app.since)}.
              </span>
            </div>
            <Button
              variant="ghost"
              confirm={{
                title: `Disconnect ${app.name}?`,
                description:
                  "You're signed out of it everywhere. What you saved in it stays in your account.",
                action: "Disconnect",
              }}
              onClick={() => void disconnect(app.clientId)}
            >
              Disconnect
            </Button>
          </li>
        ))}
      </ul>
      <FieldError className="text-sm">{problem}</FieldError>
    </Section>
  );
}
