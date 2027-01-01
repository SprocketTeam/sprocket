import { siteUrl } from "@sprocket/course";
import type { Extension } from "@sprocket/lang";
import { PersonBadge } from "@sprocket/ui/chrome/person-badge";
import { cn } from "@sprocket/ui/lib/utils";
import type { Source } from "./installed.ts";
import { usePublisher } from "./publishers.ts";

/** The publisher's name or username with their badge, or the name that the extension's file says. */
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
  const name = account.name ?? handle;
  return (
    <span className={cn("inline-flex min-w-0 items-center gap-1", className)}>
      {link ? (
        <a
          href={`${siteUrl()}/${handle}`}
          target="_blank"
          rel="noopener noreferrer"
          className="link truncate"
        >
          {handle || name}
        </a>
      ) : (
        <span className="truncate">{name}</span>
      )}
      <PersonBadge
        badge={account.badge}
        hint={link}
        className={link ? "size-3.5" : "size-3 opacity-80"}
      />
    </span>
  );
}
