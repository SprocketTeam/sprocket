import { hintFor } from "@sprocket/ui/lib/hint-for";
import { Badge } from "@sprocket/ui/chrome/badge";
import { cn } from "@sprocket/ui/lib/utils";
import { PROJECT_KINDS, type ProjectKind } from "./projectKinds.ts";

export function KindCards({ onPick }: { onPick: (kind: ProjectKind) => void }) {
  return PROJECT_KINDS.map((group) => (
    <div key={group.name} role="group" aria-label={group.name} className="flex flex-col gap-1.5">
      <h3 className="text-xs font-medium text-muted-fg">{group.name}</h3>
      <div className={cn("grid grid-cols-2 gap-2", group.kinds.length > 2 && "sm:grid-cols-4")}>
        {group.kinds.map((k) => (
          <button
            key={k.id}
            type="button"
            disabled={!k.type}
            {...hintFor(k.type ? undefined : "Not available yet")}
            onClick={() => onPick(k)}
            className="option-card flex flex-col items-start gap-1 rounded-lg border p-3 text-left outline-none hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent"
          >
            <span className="flex w-full items-center justify-between gap-2">
              <k.icon className="size-5 text-muted-fg" aria-hidden />
              {!k.type && <Badge variant="secondary">Soon</Badge>}
            </span>
            <span className="text-sm font-medium">{k.name}</span>
            <span className="text-xs text-muted-fg">{k.description}</span>
          </button>
        ))}
      </div>
    </div>
  ));
}
