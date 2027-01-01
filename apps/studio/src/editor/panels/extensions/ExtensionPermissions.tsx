import { docsPageUrl } from "@sprocket/course";
import { RiExternalLinkLine } from "@remixicon/react";
import { Button } from "@sprocket/ui/chrome/button";
import { Empty, EmptyDescription } from "@sprocket/ui/chrome/empty";
import { lastUsed, useActivity } from "../../../extensions/activity.ts";
import { setGrants, useGrants, type CatalogEntry } from "../../../extensions/installed.ts";
import { PermissionList } from "../../../extensions/PermissionList.tsx";
import { reviewQueue } from "../../../extensions/requests.ts";
import { time } from "./time.ts";

export function ExtensionPermissions({ entry }: { entry: CatalogEntry }) {
  const { extension } = entry;
  useActivity(extension.id);
  const { granted, disabled: off } = useGrants(extension.id);
  const fixed = !extension.granularPermissions;
  const offReason = off ? "It's off. Turn it on first." : undefined;
  if (!extension.permissions.length)
    return (
      <Empty className="p-3">
        <EmptyDescription>No permissions</EmptyDescription>
      </Empty>
    );
  return (
    <div className="grid max-w-3xl gap-3">
      <p className="text-xs text-muted-fg">
        {granted.length} of {extension.permissions.length} allowed, for this extension in this
        browser, in every project.{" "}
        <a
          href={docsPageUrl("extensions/permissions")}
          target="_blank"
          rel="noopener noreferrer"
          className="link inline-flex items-center gap-0.5"
        >
          About permissions <RiExternalLinkLine className="size-3" />
        </a>
      </p>
      <PermissionList
        extension={extension}
        granted={granted}
        onChange={(next) => setGrants(extension.id, next)}
        disabledWhy={
          offReason ??
          (fixed
            ? "It needs all of these, so they're allowed together. Turn it off to take them back."
            : undefined)
        }
        note={(permission) => {
          const used = lastUsed(extension.id, permission);
          return used ? `Last used ${time(used)}` : "Not used yet";
        }}
      />
      {!fixed && (
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="outline"
            disabledWhy={offReason}
            onClick={() => reviewQueue.set([...reviewQueue.get(), { id: extension.id }])}
          >
            Review all…
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={granted.length === 0}
            disabledWhy={offReason}
            onClick={() => setGrants(extension.id, [])}
          >
            Take back all
          </Button>
        </div>
      )}
    </div>
  );
}
