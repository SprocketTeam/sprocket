import { FieldError } from "@sprocket/ui/chrome/field";
import { Button } from "@sprocket/ui/chrome/button";
import { getRouteApi } from "@tanstack/react-router";
import { useState } from "react";
import { useSiteLinks } from "#lib/site.ts";
import { errorOf } from "../client.ts";
import { everything } from "../everything.ts";
import { Section } from "../Section.tsx";
import { browserName } from "./browserName.ts";
import { Mail } from "#lib/legal/Mail.tsx";

const route = getRouteApi("/_site/dashboard/account");

export function DownloadSection() {
  const data = route.useLoaderData();
  const { studio } = useSiteLinks();
  const [downloading, setDownloading] = useState<string>();
  const [problem, setProblem] = useState<string>();

  async function download() {
    setProblem(undefined);
    setDownloading("Downloading…");
    try {
      const { user, profile, home, plan, security, organizations, apps, sessions } = data;
      const account = {
        ...user,
        profile,
        home,
        plan,
        security,
        organizations,
        connectedApps: apps?.connected ?? [],
        apps: apps?.mine ?? [],
        // Never the tokens, which would sign someone in.
        devices: sessions.map((s) => ({ device: browserName(s.userAgent), since: s.createdAt })),
      };
      const zip = await everything(studio, account, (done, total) => {
        if (total) setDownloading(`Downloading ${done} of ${total}…`);
      });
      const url = URL.createObjectURL(zip);
      Object.assign(document.createElement("a"), { href: url, download: "Sprocket.zip" }).click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (error) {
      setProblem(errorOf(error, "Couldn't download your data."));
    }
    setDownloading(undefined);
  }

  return (
    <Section
      id="download"
      title="Download my data"
      description="A zip file with your account details, your projects in Sprocket Cloud, the projects you share, your cloud variables, your lesson progress, and your synced settings."
    >
      {Object.values(data.failed).some(Boolean) ? (
        <p className="text-sm text-muted-fg">
          Some of your account didn't load. Reload the page to download everything. Still having
          trouble? Email <Mail to="privacy" /> and we'll help you out.
        </p>
      ) : (
        <div className="flex items-center gap-3">
          <Button
            size="lg"
            variant="outline"
            disabled={!!downloading}
            onClick={() => void download()}
          >
            {downloading ?? "Download"}
          </Button>
          <FieldError className="text-sm">{problem}</FieldError>
        </div>
      )}
    </Section>
  );
}
