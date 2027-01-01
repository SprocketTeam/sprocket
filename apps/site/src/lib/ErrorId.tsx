import { lazy, Suspense, type ComponentType } from "react";
import { logError } from "./logError.ts";
import { PageError } from "./pageError.ts";

// Every page can show an error, so this loads only then. Without it, the ID can still be selected.
const CopyButton = lazy<ComponentType<{ text: string; label: string }>>(() =>
  import("./ui/CopyButton.tsx").then(
    ({ CopyButton }) => ({ default: CopyButton }),
    () => ({ default: () => null }),
  ),
);

export function ErrorId({ id }: { id: string }) {
  return (
    <div className="flex items-center gap-1 text-xs text-muted-fg">
      <span>
        Error ID <span className="font-mono">{id}</span>
      </span>
      <Suspense>
        <CopyButton text={id} label="Copy Error ID" />
      </Suspense>
    </div>
  );
}

const ids = new WeakMap<object, string>();

/** The id a server gave an error, or a new one for the line this writes in the browser's log. */
export function errorIdOf(error: unknown, path: string): string | undefined {
  if (error instanceof PageError) return error.id;
  if (!error || typeof error !== "object") return undefined;
  if (!ids.has(error)) ids.set(error, logError(error, path).id);
  return ids.get(error);
}
