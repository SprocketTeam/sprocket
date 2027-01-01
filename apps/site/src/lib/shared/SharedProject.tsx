import { RiEyeLine } from "@remixicon/react";
import { licenseOf, readUrlParamsMessage } from "@sprocket/course";
import { useEffect, useRef } from "react";
import { Comments } from "#lib/comments/Comments.tsx";
import { opened } from "#lib/history/actions.ts";
import { LikeButton } from "#lib/likes/LikeButton.tsx";
import { PersonBadge } from "@sprocket/ui/chrome/person-badge";
import { PersonLink } from "#lib/people/PersonLink.tsx";
import { ReportProject } from "#lib/ReportProject.tsx";
import { ButtonAnchor } from "#lib/ui/ButtonLink.tsx";
import { Details } from "#lib/ui/Details.tsx";
import { Tagline } from "./Tagline.tsx";
import type { SharedPage } from "./load.ts";

/** A shared project's page, the same for a public one and for one with only a link. */
export function SharedProject({ page }: { page: SharedPage }) {
  const { shared, like, profile, embed, edit, preview, report, comments } = page;
  const frame = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    // The project changed its URL parameters. Only this page's query changes, and never its history.
    // The router isn't told, because it would load the page and the project again.
    const showParams = (event: MessageEvent) => {
      if (!frame.current || event.source !== frame.current.contentWindow) return;
      const params = readUrlParamsMessage(event.data);
      if (!params) return;
      const url = new URL(location.href);
      url.search = params.toString();
      History.prototype.replaceState.call(history, history.state, "", url);
    };
    window.addEventListener("message", showParams);
    return () => window.removeEventListener("message", showParams);
  }, []);

  useEffect(() => {
    // The history is only a help, so nobody hears when it fails.
    if (page.keepsHistory) opened({ data: shared.id }).catch(() => {});
  }, [shared.id, page.keepsHistory]);

  const license = licenseOf(shared.license);
  const when = new Date(shared.updatedAt).toLocaleDateString("en-US", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
  return (
    <main className="mx-auto grid w-full max-w-7xl flex-1 content-start gap-4 px-6 pt-8 pb-24">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="min-w-0 font-heading text-2xl font-semibold tracking-tight wrap-anywhere">
          {shared.name}
        </h1>
        <div className="flex flex-wrap gap-2">
          {preview && (
            <ButtonAnchor variant="outline" href={preview}>
              {shared.access.copies ? "Make a Copy" : "View Blocks and Code"}
            </ButtonAnchor>
          )}
          {edit && <ButtonAnchor href={edit}>Edit</ButtonAnchor>}
        </div>
      </div>
      {/* As big as fits with the bar under it, so the whole project shows without scrolling. */}
      <div className="mx-auto w-full overflow-hidden rounded-xl border bg-card sm:max-w-[calc((100dvh-13rem)*16/9.8)]">
        {/* 16 by 9, plus the runner's bar. The page sandboxes itself (ADR 0063). */}
        <iframe
          ref={frame}
          title={shared.name}
          src={embed}
          allow="autoplay *; fullscreen *; clipboard-write *; gamepad *"
          className="aspect-[16/9.8] w-full max-sm:aspect-auto max-sm:h-[75svh]"
        />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <Details className="min-w-0 text-sm text-muted-fg">
          {profile ? (
            <span className="inline-flex items-center gap-1">
              <PersonLink username={profile} className="link-quiet font-medium text-fg">
                {shared.username}
              </PersonLink>
              <PersonBadge badge={page.badge} />
            </span>
          ) : (
            <span className="font-medium text-fg">{shared.username}</span>
          )}
          <span>Updated {when}</span>
        </Details>
        <div className="flex flex-wrap items-center gap-2">
          {shared.views !== undefined && (
            <span className="flex h-8 items-center gap-1.5 px-2 text-sm text-muted-fg tabular-nums">
              <RiEyeLine aria-hidden="true" className="size-4" />
              {shared.views.toLocaleString("en-US")}
              <span className="sr-only">{shared.views === 1 ? " view" : " views"}</span>
            </span>
          )}
          {like && <LikeButton key={shared.id} id={shared.id} state={like} />}
          <ReportProject url={report.url} version={shared.version} reporter={report.as} />
        </div>
      </div>
      <div className="grid gap-3 text-sm">
        {shared.tagline && <Tagline key={shared.tagline} text={shared.tagline} />}
        <p className="text-muted-fg">
          {license.url ? (
            <a href={license.url} target="_blank" rel="noopener" className="link-quiet">
              {license.name} ({license.short})
            </a>
          ) : (
            license.name
          )}
          . {license.allows}.
        </p>
      </div>
      {comments && <Comments key={shared.id} shareId={shared.id} />}
    </main>
  );
}
