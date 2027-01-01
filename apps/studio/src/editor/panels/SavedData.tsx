import { SAVED_STORE, type Value } from "@sprocket/lang";
import { useEffect, useState } from "react";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@sprocket/ui/chrome/alert-dialog";
import { Button } from "@sprocket/ui/chrome/button";
import { HoldButton } from "@sprocket/ui/chrome/hold-button";
import { useStudio } from "../../project/store.ts";
import {
  clearSaved,
  onSavedDataChange,
  savedData,
  writeSaved,
  type SavedEntry,
} from "../projects/storage.ts";
import { Heading, Values } from "./debuggerValues.tsx";
import { useKept } from "../../ui/useKept.ts";

function useSavedData(workspace: string) {
  const [read, setRead] = useState(() => ({ workspace, entries: savedData(workspace) }));
  if (read.workspace !== workspace) setRead({ workspace, entries: savedData(workspace) });
  useEffect(
    () => onSavedDataChange(() => setRead({ workspace, entries: savedData(workspace) })),
    [workspace],
  );
  return read.entries;
}

const isVariables = (store?: string) => store === SAVED_STORE;
const titleOf = (store: string) => (isVariables(store) ? "Saved variables" : store);

function parsed(entries: SavedEntry[]): Record<string, Value> {
  return Object.fromEntries(
    entries.map((e) => {
      try {
        return [e.key, JSON.parse(e.raw) as Value];
      } catch {
        return [e.key, e.raw];
      }
    }),
  );
}

/** The Debugger's view of what saved variables and Storage blocks have kept, to read, edit and clear. */
export function SavedData() {
  const workspace = useStudio((s) => s.workspace);
  const entries = useSavedData(workspace);
  const [clearing, setClearing] = useState<{ store?: string } | null>(null);
  const shown = useKept(clearing);
  const stores = [...new Set(entries.map((e) => e.store))].sort(
    (a, b) => Number(isVariables(b)) - Number(isVariables(a)),
  );

  return (
    <section aria-label="Saved data" className="flex flex-col pb-2">
      <Heading
        action={
          entries.length > 0 && (
            <Button size="xs" variant="ghost" onClick={() => setClearing({})}>
              Clear All
            </Button>
          )
        }
      >
        Saved Data
      </Heading>
      {!entries.length && (
        <p className="px-3 text-muted-fg">
          Nothing saved yet. Saved variables and Storage blocks keep data here between runs.
        </p>
      )}
      {stores.map((name) => {
        const rows = entries.filter((e) => e.store === name);
        return (
          <section key={name} aria-label={titleOf(name)} className="flex flex-col">
            <div className="group flex h-6 items-center gap-2 pr-1 pl-3">
              <span className={isVariables(name) ? "font-medium" : "font-mono font-medium"}>
                {titleOf(name)}
              </span>
              <span className="text-muted-fg">
                {rows.length} {isVariables(name) ? "variables" : "keys"}
              </span>
              <Button
                size="xs"
                variant="ghost"
                className="ml-auto text-muted-fg opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                onClick={() => setClearing({ store: name })}
              >
                Clear
              </Button>
            </div>
            <Values
              values={parsed(rows)}
              empty=""
              onEdit={(key, value) => {
                writeSaved(workspace, name, key, value);
                return true;
              }}
              onDelete={(key) => clearSaved(workspace, name, key)}
            />
          </section>
        );
      })}
      <AlertDialog open={!!clearing} onOpenChange={(open) => !open && setClearing(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {shown?.store === undefined
                ? "Clear all saved data?"
                : isVariables(shown.store)
                  ? "Clear saved variables?"
                  : `Clear ${shown.store}?`}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {shown?.store === undefined
                ? "Every store starts over empty, and saved variables start at their first values, the next time the project runs."
                : isVariables(shown.store)
                  ? "Saved variables start at their first values the next time the project runs."
                  : `${shown.store} starts over empty the next time the project runs.`}{" "}
              This can't be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <HoldButton
              onHold={() => {
                if (clearing) clearSaved(workspace, clearing.store);
                setClearing(null);
              }}
            >
              Hold to Clear
            </HoldButton>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
