import { siteUrl } from "@sprocket/course";
import type { Extension } from "@sprocket/lang";
import { PersonLabel } from "@sprocket/ui/chrome/person-label";
import { cn } from "@sprocket/ui/lib/utils";
import type { Source } from "./installed.ts";
import { usePublisher } from "./publishers.ts";

/** The publisher's @username linked to their profile, or only their name without the link. Without an account, what the extension's file says. */
export function PublisherName({
  extension,
  source,
  link = true,
  className,
}: {
  extension: Extension;
  source?: Pick<Source, "url">;
  /** Off inside a button, which has room only for the name and a hint of its own. */
  link?: boolean;
  className?: string;
}) {
  const account = usePublisher(extension, source);
  if (!account) return <span className={cn("truncate", className)}>{extension.publisher}</span>;
  const handle = `@${account.username}`;
  return (
    <PersonLabel badge={account.badge} hint={link} className={className}>
      {link ? (
        <a
          href={`${siteUrl()}/${handle}`}
          target="_blank"
          rel="noopener noreferrer"
          className="link"
        >
          {handle}
        </a>
      ) : (
        (account.name ?? handle)
      )}
    </PersonLabel>
  );
}
