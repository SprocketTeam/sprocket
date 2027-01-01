// import { PRODUCT } from "@sprocket/course";
import { createLink } from "@tanstack/react-router";
import type { ComponentProps, ReactNode } from "react";
import { PREVIEWS } from "./previews.ts";
import { useSite, useSiteLinks } from "./site.ts";

function Anchor(props: ComponentProps<"a">) {
  return (
    <li>
      <a {...props} className="motion-hover text-muted-fg hover:text-fg" />
    </li>
  );
}
const PageLink = createLink(Anchor);

function Links({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="grid content-start gap-3">
      <h2 className="font-heading font-medium">{title}</h2>
      <ul className="grid gap-2">{children}</ul>
    </div>
  );
}

export function Footer() {
  const { organizationsOpen } = useSite();
  const links = useSiteLinks();
  return (
    <footer className="border-t text-sm">
      <div className="mx-auto grid w-full max-w-7xl gap-10 px-6 py-12 md:grid-cols-[1fr_auto]">
        <div className="grid content-start gap-3 text-muted-fg">
          {/*<p className="font-heading text-lg font-semibold tracking-tight text-fg">{PRODUCT}</p>*/}
          <p>
            © 2026 Sprocket Team and contributors
            <br />
            Open source (MIT)
            <br />
            {PREVIEWS ? (
              <>
                Not affiliated with Scratch, TurboWarp, or PenguinMod
                <br />
                Scratch is a project of the Scratch Foundation
              </>
            ) : (
              "Not affiliated with Scratch"
            )}
          </p>
        </div>
        <nav aria-label="Footer" className="grid grid-cols-2 gap-x-16 gap-y-8 sm:grid-cols-3">
          <Links title="Product">
            <Anchor href={links.studio}>Studio</Anchor>
            <PageLink to="/download">Download</PageLink>
            <PageLink to="/academy">Academy</PageLink>
            <PageLink to="/explore">Explore</PageLink>
            {organizationsOpen && <PageLink to="/organizations">Organizations</PageLink>}
          </Links>
          <Links title="Help">
            <Anchor href={links.docs}>Documentation</Anchor>
            <Anchor href={`${links.docs}/support`}>Support</Anchor>
            <PageLink to="/" hash="faq">
              FAQ
            </PageLink>
            <PageLink to="/news">News</PageLink>
          </Links>
          <Links title="Policies">
            <PageLink to="/terms">Terms</PageLink>
            <PageLink to="/privacy">Privacy</PageLink>
            <PageLink to="/guidelines">Guidelines</PageLink>
          </Links>
        </nav>
      </div>
    </footer>
  );
}
