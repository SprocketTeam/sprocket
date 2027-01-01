import { RiSearchLine } from "@remixicon/react";
import { Button } from "@sprocket/ui/chrome/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandLabel,
  CommandList,
} from "@sprocket/ui/chrome/command";
import { Dialog, DialogContent, DialogTitle } from "@sprocket/ui/chrome/dialog";
import { Kbd } from "@sprocket/ui/chrome/kbd";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useState, useSyncExternalStore } from "react";
import type { Place } from "./places.ts";

const never = () => () => {};
const onMac = () => /Mac|iPhone|iPad/.test(navigator.platform);

const keyOf = ({ to, hash, label }: Place) => `${to}#${hash ?? ""}:${label}`;

/** Finds the dashboard's pages and settings. */
export function DashboardSearch({ groups }: { groups: { label: string; places: Place[] }[] }) {
  const [open, setOpen] = useState(false);
  const mac = useSyncExternalStore(never, onMac, () => true);
  const navigate = useNavigate();
  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "k" || event.shiftKey || event.altKey) return;
      if (!event.metaKey && !event.ctrlKey) return;
      event.preventDefault();
      setOpen((now) => !now);
    };
    window.addEventListener("keydown", press);
    return () => window.removeEventListener("keydown", press);
  }, []);

  return (
    <>
      <Button
        variant="outline"
        size="lg"
        aria-label="Search"
        onClick={() => setOpen(true)}
        className="text-muted-fg sm:w-64 sm:justify-start"
      >
        <RiSearchLine />
        <span className="max-sm:hidden">Search</span>
        <Kbd className="ml-auto max-sm:hidden">{mac ? "⌘K" : "Ctrl K"}</Kbd>
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="gap-0 overflow-hidden p-0">
          <DialogTitle className="sr-only">Search</DialogTitle>
          <Command>
            <CommandInput placeholder="Search pages and settings" autoFocus />
            <CommandList>
              <CommandEmpty className="text-sm">No matches</CommandEmpty>
              {groups.map(({ label, places }) => (
                <CommandGroup key={label}>
                  <CommandLabel>{label}</CommandLabel>
                  {places.map((place) => (
                    <CommandItem
                      key={keyOf(place)}
                      value={keyOf(place)}
                      label={place.label}
                      keywords={place.keywords}
                      icon={<place.icon />}
                      className="min-h-8 text-sm"
                      onSelect={() => {
                        setOpen(false);
                        void navigate({ to: place.to, hash: place.hash });
                      }}
                    >
                      {place.label}
                    </CommandItem>
                  ))}
                </CommandGroup>
              ))}
            </CommandList>
          </Command>
        </DialogContent>
      </Dialog>
    </>
  );
}
