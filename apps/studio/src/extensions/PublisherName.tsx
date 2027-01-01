import { siteUrl } from "@sprocket/course";
import type { Extension } from "@sprocket/lang";
import { PersonBadge } from "@sprocket/ui/chrome/person-badge";
import { cn } from "@sprocket/ui/lib/utils";
import type { Source } from "./installed.ts";
import { usePublisher } from "./publishers.ts";

/** The publisher's account with its badge, or the name that the extension's file says. */
export function PublisherName({
  extension,
  source,
  link = true,
  className,
}: {
  extension: Extension;
  source?: Pick<Source, "url">;
  /** Off inside a button. */
  link?: boolean;
  className?: string;
}) {
  const account = usePublisher(extension, source);
  if (!account) return <span className={cn("truncate", className)}>{extension.publisher}</span>;
  const name = `@${account.username}`;
  return (
    <span className={cn("inline-flex min-w-0 items-center gap-1", className)}>
      {link ? (
        <a
          href={`${siteUrl()}/${name}`}
          target="_blank"
          rel="noopener noreferrer"
          className="link truncate"
        >
          {name}
        </a>
      ) : (
        <span className="truncate">{name}</span>
      )}
      <PersonBadge badge={account.badge} className="size-3.5" />
    </span>
  );
}
