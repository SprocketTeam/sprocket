import { FieldError } from "@sprocket/ui/chrome/field";
import { Button } from "@sprocket/ui/chrome/button";
import { useLocation, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { Page } from "#lib/Page.tsx";
import { useSiteLinks } from "#lib/site.ts";
import { ButtonAnchor } from "#lib/ui/ButtonLink.tsx";
import { CopyButton } from "#lib/ui/CopyButton.tsx";
import { callAccount, errorOf } from "../client.ts";
import { AppForm } from "./AppForm.tsx";

interface App {
  clientId: string;
  name: string;
  project: string;
  redirects: string[];
}

export function Apps({ apps }: { apps: App[] }) {
  const router = useRouter();
  const links = useSiteLinks();
  // The studio's project settings link here with the project filled in.
  const params = new URLSearchParams(useLocation({ select: (l) => l.searchStr }));
  const project = params.get("project") ?? "";
  const name = params.get("name") ?? "";

  /** An app's client ID, or "new". */
  const [editing, setEditing] = useState<string | null>(
    project && !apps.some((app) => app.project === project) ? "new" : null,
  );
  const [problem, setProblem] = useState<string>();
  const close = () => setEditing(null);

  async function remove(clientId: string) {
    setProblem(undefined);
    try {
      await callAccount("/apps/delete", { clientId });
      await router.invalidate();
    } catch (error) {
      setProblem(errorOf(error, "Couldn't delete the app."));
    }
  }

  return (
    <Page
      narrow
      title="Apps"
      description="Let people sign in to a project you put on the web with their Sprocket account."
      actions={
        <div className="flex shrink-0 gap-2">
          <ButtonAnchor variant="ghost" href={`${links.docs}/apps/sign-in-with-sprocket`}>
            Docs
          </ButtonAnchor>
          {editing !== "new" && (
            <Button size="lg" variant="outline" onClick={() => setEditing("new")}>
              New App
            </Button>
          )}
        </div>
      }
    >
      <div className="divide-y rounded-xl bg-card">
        {editing === "new" && <AppForm name={name} project={project} onDone={close} />}
        {apps.map((app) =>
          editing === app.clientId ? (
            <AppForm key={app.clientId} {...app} onDone={close} />
          ) : (
            <div key={app.clientId} className="flex items-start justify-between gap-4 px-4 py-3">
              <div className="grid min-w-0 gap-0.5 text-sm">
                <span className="font-medium">{app.name}</span>
                <span className="flex items-center gap-1 text-muted-fg">
                  App ID
                  <code className="truncate font-mono text-xs">{app.clientId}</code>
                  <CopyButton text={app.clientId} label="Copy app ID" />
                </span>
                {app.redirects.map((address) => (
                  <span key={address} className="truncate text-muted-fg">
                    {address}
                  </span>
                ))}
              </div>
              <div className="flex shrink-0 gap-1">
                <Button variant="ghost" onClick={() => setEditing(app.clientId)}>
                  Edit
                </Button>
                <Button
                  variant="ghost"
                  confirm={{
                    title: `Delete ${app.name}?`,
                    description:
                      "Everyone signed in to it is signed out, and its app ID stops working. What they saved stays in their accounts.",
                    action: "Delete App",
                  }}
                  onClick={() => void remove(app.clientId)}
                >
                  Delete
                </Button>
              </div>
            </div>
          ),
        )}
        {!apps.length && editing !== "new" && (
          <p className="p-4 text-sm text-muted-fg">You haven't made any apps.</p>
        )}
      </div>
      <FieldError className="text-sm">{problem}</FieldError>
    </Page>
  );
}
