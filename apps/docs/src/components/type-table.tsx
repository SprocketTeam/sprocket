import { RiArrowDownSLine } from "@remixicon/react";
import { cn } from "@sprocket/ui/lib/utils";
import Link from "fumadocs-core/link";
import type { TypeNode } from "fumadocs-ui/components/type-table";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "fumadocs-ui/components/ui/collapsible";
import { useEffect, useState, type ComponentProps } from "react";

const field = "text-fd-muted-foreground not-prose pe-2";

const currentHash = () => {
  const hash = window.location.hash.slice(1);
  try {
    return decodeURIComponent(hash);
  } catch {
    return hash;
  }
};

// Fumadocs' own table writes the row's hash into the URL on open, which makes the router scroll to it.
export function TypeTable({
  id,
  type,
  className,
  ...props
}: { type: Record<string, TypeNode> } & ComponentProps<"div">) {
  return (
    <div
      id={id}
      className={cn(
        "@container my-6 flex flex-col overflow-hidden rounded-2xl border bg-fd-card p-1 text-sm text-fd-card-foreground",
        className,
      )}
      {...props}
    >
      <div className="not-prose flex items-center px-3 py-1 font-medium text-fd-muted-foreground">
        <p className="w-1/4">Prop</p>
        <p className="@max-xl:hidden">Type</p>
      </div>
      {Object.entries(type).map(([name, item]) => (
        <Item key={name} parentId={id} name={name} item={item} />
      ))}
    </div>
  );
}

function Item({
  parentId,
  name,
  item: {
    parameters = [],
    description,
    required = false,
    deprecated,
    typeDescription,
    default: defaultValue,
    type,
    typeDescriptionLink,
    returns,
  },
}: {
  parentId?: string;
  name: string;
  item: TypeNode;
}) {
  const [open, setOpen] = useState(false);
  const id = parentId ? `${parentId}-${name}` : undefined;

  useEffect(() => {
    if (!id) return;
    const openIfLinked = () => {
      if (currentHash() === id) setOpen(true);
    };
    openIfLinked();
    window.addEventListener("hashchange", openIfLinked);
    return () => window.removeEventListener("hashchange", openIfLinked);
  }, [id]);

  return (
    <Collapsible
      id={id}
      open={open}
      onOpenChange={setOpen}
      className={cn(
        "scroll-m-20 overflow-hidden rounded-xl border transition-all",
        open ? "bg-fd-background shadow-sm not-last:mb-2" : "border-transparent",
      )}
    >
      <CollapsibleTrigger className="group not-prose relative flex w-full flex-row items-center px-3 py-2 text-start hover:bg-fd-accent">
        <code
          className={cn(
            "w-1/4 min-w-fit pe-2 font-mono font-medium text-fd-primary",
            deprecated && "text-fd-muted-foreground line-through",
          )}
        >
          {name}
          {!required && "?"}
        </code>
        {typeDescriptionLink ? (
          <Link href={typeDescriptionLink} className="underline @max-xl:hidden">
            {type}
          </Link>
        ) : (
          <span className="@max-xl:hidden">{type}</span>
        )}
        <RiArrowDownSLine className="absolute inset-e-2 size-4 text-fd-muted-foreground transition-transform group-data-[open]:rotate-180" />
      </CollapsibleTrigger>
      <CollapsibleContent>
        <div className="fd-scroll-container grid grid-cols-[1fr_3fr] gap-y-4 overflow-auto border-t p-3 text-sm">
          <div className="prose prose-sm prose-no-margin col-span-full empty:hidden">
            {description}
          </div>
          {typeDescription && (
            <>
              <p className={field}>Type</p>
              <p className="not-prose my-auto">{typeDescription}</p>
            </>
          )}
          {defaultValue && (
            <>
              <p className={field}>Default</p>
              <p className="not-prose my-auto">{defaultValue}</p>
            </>
          )}
          {parameters.length > 0 && (
            <>
              <p className={field}>Parameters</p>
              <div className="flex flex-col gap-2">
                {parameters.map((param) => (
                  <div key={param.name} className="inline-flex flex-wrap items-center gap-1">
                    <p className="not-prose font-medium text-nowrap">{param.name} -</p>
                    <div className="prose prose-sm prose-no-margin">{param.description}</div>
                  </div>
                ))}
              </div>
            </>
          )}
          {returns && (
            <>
              <p className={field}>Returns</p>
              <div className="prose prose-sm prose-no-margin my-auto">{returns}</div>
            </>
          )}
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}
