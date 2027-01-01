import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "#lib/head.ts";
import { Page } from "#lib/Page.tsx";
import { useSiteLinks } from "#lib/site.ts";
import { ButtonAnchor } from "#lib/ui/ButtonLink.tsx";

export const Route = createFileRoute("/_site/download")({
  head: () =>
    pageHead("Download", {
      description: "Sprocket Desktop for macOS, Windows, and Linux is coming soon.",
    }),
  component: Download,
});

function Download() {
  const links = useSiteLinks();
  return (
    <Page title="Sprocket Desktop" description="Coming soon for macOS, Windows, and Linux." narrow>
      <p className="text-pretty text-muted-fg">
        The desktop app will open and save projects as files on your computer, and work without a
        connection. Until then, Sprocket Studio runs in your browser with nothing to install.
      </p>
      <div className="flex flex-wrap gap-2">
        <ButtonAnchor href={links.studio}>Open Studio</ButtonAnchor>
      </div>
    </Page>
  );
}
