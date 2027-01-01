import { DOMAIN, siteUrl } from "@sprocket/course";
import { RiMore2Line, RiResetLeftLine, RiSearchLine } from "@remixicon/react";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Badge } from "@sprocket/ui/chrome/badge";
import { Button } from "@sprocket/ui/chrome/button";
import { Tabs, TabsList, TabsTrigger } from "@sprocket/ui/chrome/tabs";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@sprocket/ui/chrome/dropdown-menu";
import { spotlight } from "@sprocket/ui/lib/spotlight";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@sprocket/ui/chrome/input-group";
import { Hint } from "../../../ui/Hint.tsx";
import { SyncStatusButton } from "../../../account/SyncStatus.tsx";
import { useMotionReduced } from "../../../motion.ts";
import { registerSettingsFind } from "../../canvas/find.ts";
import { runCommand } from "../../shell/commands.ts";
import {
  settingsScope,
  takePendingCategory,
  usePendingCategory,
  type SettingsScope,
} from "../../../settings/category.ts";
import { useStudio } from "../../../project/store.ts";
import { useProjectValues } from "../../../settings.ts";
import { isProjectSetting } from "../../../settings/schema.ts";
import { useKeybindings } from "../../../settings/keybindings.ts";
import { KeybindingsSection } from "../../../settings/KeybindingsSection.tsx";
import { matchingCommands, resetAllKeybindings } from "../../../settings/keybindingsSection.ts";
import { SettingRow } from "./SettingRow.tsx";
import { matches, SETTINGS } from "./settingsList.tsx";
import { CATEGORIES, DANGER_ZONE, SHORTCUTS } from "./settingsTypes.ts";

export function SettingsPanel() {
  const [query, setQuery] = useState("");
  const list = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const lesson = useStudio((s) => !!s.owner);
  const picked = settingsScope.useValue();
  const scope = lesson ? "user" : picked;
  const projectName = useStudio((s) => s.project.name);
  const inProject = Object.keys(useProjectValues()).length;
  const shown = SETTINGS.filter(
    (s) => matches(s, query) && (scope === "user" || isProjectSetting(s.id)),
  );
  const bindings = useKeybindings();
  const reduceMotion = useMotionReduced();
  const commands = scope === "user" ? matchingCommands(query, bindings) : [];
  const has = (c: string) => shown.some((s) => s.category === c);
  const regular = CATEGORIES.filter((c) => c !== DANGER_ZONE && has(c));
  const danger = has(DANGER_ZONE);
  // Keyboard Shortcuts sits just above the Danger Zone, which is always last.
  const categories: string[] = [
    ...regular,
    ...(commands.length ? [SHORTCUTS] : []),
    ...(danger ? [DANGER_ZONE] : []),
  ];
  const found = shown.length + commands.length;
  const scrollTo = (category: string) => {
    const box = list.current;
    const section = category.startsWith("#")
      ? box?.querySelector(`[data-setting="${category.slice(1)}"]`)
      : box?.querySelector(`[data-category="${category}"]`);
    if (!box || !section) return null;
    // scrollIntoView would also scroll the panel around the list, hiding the header.
    const top = section.getBoundingClientRect().top - box.getBoundingClientRect().top;
    box.scrollTo({ top: box.scrollTop + top, behavior: reduceMotion ? "auto" : "smooth" });
    return category.startsWith("#") ? section : section.querySelector("h2");
  };
  useEffect(
    () =>
      registerSettingsFind({
        focus: () => {
          search.current?.focus();
          search.current?.select();
        },
        focused: () => document.activeElement === search.current,
      }),
    [],
  );
  const pending = usePendingCategory();
  const [shownPending, setShownPending] = useState(pending);
  if (pending !== shownPending) {
    setShownPending(pending);
    if (pending) setQuery("");
  }
  const reveal = useEffectEvent((category: string) =>
    requestAnimationFrame(() => spotlight(scrollTo(category))),
  );
  useEffect(() => {
    if (!pending) return;
    reveal(pending);
    takePendingCategory();
  }, [pending]);
  return (
    <div className="@container/settings flex size-full min-h-0 flex-col overflow-hidden">
      <div className="flex items-center gap-2 border-b px-3 py-2 @lg/settings:gap-3 @lg/settings:px-6 @lg/settings:py-3">
        <InputGroup className="h-8 max-w-xl min-w-0 flex-1">
          <InputGroupAddon>
            <RiSearchLine />
          </InputGroupAddon>
          <InputGroupInput
            ref={search}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === "Escape" && setQuery("")}
            placeholder="Search settings"
            aria-label="Search settings"
          />
        </InputGroup>
        {query && (
          <span className="shrink-0 text-xs text-muted-fg">
            {found === 1 ? "1 result" : `${found} results`}
          </span>
        )}
        <div className="ml-auto flex shrink-0 items-center gap-0.5">
          <SyncStatusButton />
          <DropdownMenu>
            <Hint label="More">
              <DropdownMenuTrigger
                render={<Button variant="ghost" size="icon-sm" aria-label="More" />}
              >
                <RiMore2Line />
              </DropdownMenuTrigger>
            </Hint>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={() => runCommand("settings.export")}>
                Export Settings…
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => runCommand("settings.import")}>
                Import Settings…
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      {!lesson && (
        <div className="flex h-9 shrink-0 items-center gap-2 border-b px-3 @lg/settings:px-6">
          <Tabs value={scope} onValueChange={(next) => settingsScope.set(next as SettingsScope)}>
            <TabsList variant="line" aria-label="Whose settings">
              <TabsTrigger value="user">User</TabsTrigger>
              <TabsTrigger value="project">
                Project
                {inProject > 0 && <Badge variant="secondary">{inProject}</Badge>}
              </TabsTrigger>
            </TabsList>
          </Tabs>
          {scope === "project" && (
            <>
              <span className="truncate text-xs text-muted-fg">
                Saved in {projectName}, for everyone who opens it
              </span>
              {inProject > 0 && (
                <Button
                  size="xs"
                  variant="ghost"
                  className="ml-auto"
                  onClick={() => runCommand("settings.clearProject")}
                >
                  <RiResetLeftLine />
                  Clear All
                </Button>
              )}
            </>
          )}
        </div>
      )}
      <div className="flex min-h-0 flex-1 flex-col @2xl/settings:flex-row">
        <nav
          className="flex shrink-0 scroll-fade-x gap-1 overflow-x-auto scrollbar-none border-b px-2 py-1.5 @2xl/settings:block @2xl/settings:w-44 @2xl/settings:overflow-y-auto @2xl/settings:border-r @2xl/settings:border-b-0 @2xl/settings:px-0 @2xl/settings:py-2"
          aria-label="Categories"
        >
          {categories.map((category) => (
            <button
              key={category}
              type="button"
              className="shrink-0 rounded-md px-2 py-1 text-left text-xs whitespace-nowrap text-muted-fg outline-none hover:bg-accent hover:text-fg focus-visible:ring-2 focus-visible:ring-ring @2xl/settings:block @2xl/settings:w-full @2xl/settings:rounded-none @2xl/settings:px-4 @2xl/settings:whitespace-normal"
              onClick={() => spotlight(scrollTo(category))}
            >
              {category}
            </button>
          ))}
        </nav>
        <div ref={list} className="min-w-0 flex-1 overflow-auto px-3 pb-6 @lg/settings:px-6">
          {found === 0 && <p className="pt-6 text-sm text-muted-fg">No matches</p>}
          {regular.map((category) => (
            <section key={category} data-category={category} className="max-w-3xl pt-5">
              <h2 className="mb-1 text-lg font-semibold">{category}</h2>
              {shown
                .filter((s) => s.category === category)
                .map((setting) => (
                  <SettingRow
                    key={`${scope}:${setting.id}`}
                    setting={setting}
                    query={query}
                    scope={scope}
                  />
                ))}
            </section>
          ))}
          {commands.length > 0 && (
            <section data-category={SHORTCUTS} className="max-w-3xl pt-5">
              <div className="mb-1 flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-semibold">{SHORTCUTS}</h2>
                {Object.keys(bindings).length > 0 && (
                  <Button
                    size="xs"
                    variant="ghost"
                    className="ml-auto"
                    confirm={{
                      title: "Reset all shortcuts?",
                      description: "Every shortcut goes back to its default.",
                      action: "Reset All",
                    }}
                    onClick={resetAllKeybindings}
                  >
                    <RiResetLeftLine />
                    Reset All
                  </Button>
                )}
              </div>
              <p className="text-xs text-muted-fg">
                Click a shortcut to change it. Press Escape to cancel.
              </p>
              <KeybindingsSection commands={commands} />
            </section>
          )}
          {danger && (
            <section data-category={DANGER_ZONE} className="max-w-3xl pt-5">
              <h2 className="mb-1 text-lg font-semibold text-destructive">{DANGER_ZONE}</h2>
              <p className="text-xs text-muted-fg">
                Manage your account at{" "}
                <a href={siteUrl()} target="_blank" rel="noopener noreferrer" className="link">
                  {DOMAIN}
                </a>
                .
              </p>
              {shown
                .filter((s) => s.category === DANGER_ZONE)
                .map((setting) => (
                  <SettingRow key={setting.id} setting={setting} query={query} />
                ))}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
