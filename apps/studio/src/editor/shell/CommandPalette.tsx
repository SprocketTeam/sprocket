import type { RemixiconComponentType } from "@remixicon/react";
import {
  RiArrowRightSLine,
  RiCheckLine,
  RiFileCodeLine,
  RiFileSearchLine,
  RiFontSize,
  RiPaintBrushLine,
  RiSearchLine,
  RiSettings3Line,
  RiTerminalLine,
  RiVolumeUpLine,
} from "@remixicon/react";
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import {
  Command as CommandRoot,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandLabel,
  CommandList,
  CommandSeparator,
  createCommandController,
} from "@sprocket/ui/chrome/command";
import { Kbd, KbdGroup } from "@sprocket/ui/chrome/kbd";
import { Popover, PopoverContent } from "@sprocket/ui/chrome/popover";
import { Matched } from "@sprocket/ui/chrome/matched";
import { assetRef, isImage, isSound } from "../../project/assets.ts";
import { sceneKind } from "../../project/model.ts";
import { shownSceneId, store, useStudio } from "../../project/store.ts";
import { useKeybindings } from "../../settings/keybindings.ts";
import {
  allCommands,
  commandShortcut,
  keysOf,
  runFromPalette,
  whyNot,
  type Command,
} from "./commands.ts";
import { useExtensions } from "../../extensions/installed.ts";
import { useContextVersion } from "../../extensions/context.ts";
import { recentCommands, searchCommands, usedCommands } from "./commandSearch.ts";
import { openScript, openSettings } from "./dock/dock.ts";
import { useCompact } from "./mobile.ts";
import { projectItems, ranked, score, searchName, type Found } from "./projectSearch.ts";
import { AssetImg } from "../../ui/AssetImg.tsx";
import { focusNodeRow } from "../panels/hierarchy/reveal.ts";
import { showSetting } from "../../settings/category.ts";
import { SETTINGS } from "../panels/settings/settingsList.tsx";
import { openPreview } from "../panels/preview.ts";
import { NodeIcon, SceneIcon } from "../scene/NodeIcon.tsx";
import { openScene } from "../scene/prefabMode.ts";
import {
  quickPickItems,
  quickPicks,
  useQuickPicks,
  type QuickPick,
  type QuickPickItem,
} from "./quickPick.ts";
import { findMatches, jumpToMatch } from "../sidebar/search.ts";
import { PALETTE_COMMANDS, PALETTE_FILES, PALETTE_SEARCH } from "./commandPalette.ts";

const MODES = [
  {
    prefix: PALETTE_FILES,
    title: "Go to anything",
    icon: RiFileSearchLine,
    keys: () => [keysOf("palette.files") ?? ""],
  },
  {
    prefix: PALETTE_COMMANDS,
    title: "Show and run commands",
    icon: RiTerminalLine,
    keys: () => [PALETTE_COMMANDS, keysOf("palette.commands") ?? ""],
  },
  {
    prefix: PALETTE_SEARCH,
    title: "Search for text",
    icon: RiSearchLine,
    keys: () => [PALETTE_SEARCH],
  },
];

const MAX_RESULTS = 50;

interface Item {
  key: string;
  label: string;
  detail?: string;
  icon?: RemixiconComponentType;
  media?: React.ReactNode;
  checked?: boolean;
  keys?: string[];
  /** Shown in place of the detail; the item can't be picked. */
  disabledWhy?: string;
  group: string;
  source?: QuickPickItem;
  /** Searches for this instead of running anything. */
  search?: string;
  /** The palette waits for a promise from this. */
  run?: () => unknown;
}

const PROJECT_GROUPS: Record<Found["kind"], string> = {
  script: "Scripts",
  scene: "Scenes",
  node: "Nodes",
  asset: "Assets",
  style: "Styles",
};

function FoundIcon({ item }: { item: Found }) {
  if (item.kind === "node") return <NodeIcon type={item.node.type} />;
  if (item.kind === "scene") return <SceneIcon type={sceneKind(item.scene)} />;
  if (item.kind === "script") return <RiFileCodeLine className="text-info" />;
  if (item.kind === "style") return <RiPaintBrushLine className="text-success" />;
  if (isImage(item.asset))
    return <AssetImg src={assetRef(item.id)} alt="" className="size-3.5 shrink-0 object-contain" />;
  return isSound(item.asset) ? <RiVolumeUpLine /> : <RiFontSize />;
}

function open(item: Found) {
  if (item.kind === "script") {
    store.select(item.node.id);
    openScript(item.id);
  } else if (item.kind === "scene") openScene(item.id, true);
  else if (item.kind === "node") {
    store.select(item.id);
    focusNodeRow(item.id);
  } else if (item.kind === "asset") openPreview({ kind: "asset", id: item.id });
  else store.inspectStyle(item.id);
}

const foundItem = (item: Found): Item => ({
  key: `${item.kind}:${item.id}`,
  label: item.name,
  detail: item.detail,
  media: <FoundIcon item={item} />,
  group: PROJECT_GROUPS[item.kind],
  run: () => open(item),
});

function useItems(query: string, pick: QuickPick | undefined): { items: Item[]; empty: string } {
  const bindings = useKeybindings();
  const project = useStudio((s) => s.project);
  const sceneId = useStudio(shownSceneId);
  const analyses = useStudio((s) => s.analyses);
  useStudio((s) => s.running);
  useStudio((s) => s.blockTheme);
  useStudio((s) => s.owner);
  useContextVersion();
  useExtensions();

  if (pick) {
    const items = quickPickItems(pick, query).map((item) => ({
      key: item.id,
      label: item.label,
      detail: item.detail,
      icon: item.icon,
      media: item.media,
      checked: item.checked,
      group: item.group ?? pick.title,
      source: item,
      run: item.run,
    }));
    return { items, empty: pick.loading ? "" : "No matches" };
  }

  if (query.startsWith(PALETTE_COMMANDS)) {
    const q = query.slice(1).trim();
    const found = searchCommands(usableCommands(), q, { recent: usedCommands() });
    const recent = q ? [] : recentCommands();
    const lately = recent.flatMap((id) => found.find((c) => c.id === id) ?? []);
    const items = [...lately, ...found.filter((c) => !lately.includes(c))].map((c) =>
      commandItem(c, bindings, lately.includes(c) ? "Recents" : "Commands"),
    );
    return { items, empty: "No matching commands" };
  }

  if (query.startsWith(PALETTE_SEARCH)) {
    const q = query.slice(1).trim();
    if (!q) return { items: [], empty: "Type to search the text of every script" };
    const items = findMatches(project, analyses, q, { limit: MAX_RESULTS }).flatMap((result) =>
      result.matches.map((match) => ({
        key: `${result.script.id}:${match.line}`,
        label: match.text.trim(),
        detail: `${result.script.name}.ts:${match.line}`,
        icon: RiFileCodeLine,
        group: "Text",
        run: () => jumpToMatch(result, match),
      })),
    );
    return { items, empty: "No results" };
  }

  const q = query.trim();
  const things = projectItems(project, sceneId);
  if (!q) {
    const modes: Item[] = MODES.map((m) => ({
      key: `mode:${m.prefix || "files"}`,
      label: m.title,
      icon: m.icon,
      keys: m.keys(),
      group: "Go to",
      search: m.prefix,
    }));
    const files = things.filter((i) => i.kind === "script" || i.kind === "scene").map(foundItem);
    return { items: [...modes, ...files], empty: "No matches" };
  }
  const found = ranked(things, q, (item) => searchName(item, q));
  const kinds = [...new Set(found.map(({ item }) => item.kind))];
  const groups = kinds.map((kind) => {
    const some = found.filter(({ item }) => item.kind === kind).slice(0, MAX_OF_KIND);
    return { best: some[0]!.score, items: some.map(({ item }) => foundItem(item)) };
  });
  const commands = searchCommands(
    usableCommands().filter((c) => !whyNot(c)),
    q,
    { titles: true, recent: usedCommands() },
  ).slice(0, MAX_OF_KIND);
  if (commands.length)
    groups.push({
      // A command comes before a file that only has the letters, and after one with the same name.
      best: Math.max(...commands.map((c) => score(c.title, q))) - 0.01,
      items: commands.map((c) => commandItem(c, bindings, "Commands")),
    });
  const settings = ranked(SETTINGS, q, (setting) => setting.title).slice(0, MAX_OF_KIND);
  if (settings.length)
    groups.push({
      best: settings[0]!.score - 0.02,
      items: settings.map(({ item }) => ({
        key: `setting:${item.id}`,
        label: item.title,
        detail: item.category,
        icon: RiSettings3Line,
        group: "Settings",
        run: () => {
          openSettings();
          showSetting(item.id);
        },
      })),
    });
  return {
    items: groups.sort((a, b) => b.best - a.best).flatMap((g) => g.items),
    empty: "No matches",
  };
}

const MAX_OF_KIND = 6;

/** The commands that can run now, and the ones that say why they can't. */
const usableCommands = () => allCommands().filter((c) => (c.when?.() ?? true) || whyNot(c));

function commandItem(c: Command, bindings: ReturnType<typeof useKeybindings>, group: string): Item {
  const reason = whyNot(c);
  const keys = commandShortcut(c, bindings);
  return {
    key: c.id,
    label: c.title,
    detail: reason ?? c.group,
    disabledWhy: reason,
    icon: c.icon,
    keys: keys ? [keys] : undefined,
    group,
    run: () => runFromPalette(c),
  };
}

const PLACEHOLDERS: Record<string, string> = {
  [PALETTE_FILES]: `Search files, nodes, and commands (${PALETTE_COMMANDS} for only commands, ${PALETTE_SEARCH} for text)`,
};

export function CommandPalette({
  initialQuery,
  onClose,
  anchor,
}: {
  initialQuery: string;
  onClose: () => void;
  anchor: React.RefObject<HTMLElement | null>;
}) {
  const compact = useCompact();
  const [query, setQuery] = useState(initialQuery);
  const picks = useQuickPicks();
  const pick = picks.at(-1);
  const { items, empty } = useItems(query, pick);
  const listRef = useRef<HTMLDivElement>(null);
  const [command] = useState(createCommandController);
  const [pages] = useState(() => picks.map((_, i) => String(i)));
  useLayoutEffect(() => {
    listRef.current?.scrollTo({ top: 0 });
  }, [query, pick]);
  // A step that opened from here or anywhere else is the next page.
  useLayoutEffect(() => {
    for (let i = command.getPages().length; i < picks.length; i++) command.push(String(i));
  }, [command, picks.length]);
  // A pick opens on its current item, and going back on the one that led there. It renders first.
  const from = useRef<string[]>([]);
  const land = useEffectEvent(() => {
    const key = items.find((i) =>
      pick && !query ? i.checked : i.key === from.current[picks.length],
    )?.key;
    if (key) command.setValue(key);
  });
  useEffect(() => {
    let frame = requestAnimationFrame(() => (frame = requestAnimationFrame(land)));
    return () => cancelAnimationFrame(frame);
  }, [pick]);
  const groups = [...new Set(items.map((i) => i.group))];
  const typed =
    pick || !(query.startsWith(PALETTE_COMMANDS) || query.startsWith(PALETTE_SEARCH))
      ? query
      : query.slice(1);

  const run = (item: Item | undefined) => {
    if (!item || item.disabledWhy) return;
    if (item.search !== undefined) return setQuery(item.search);
    const depth = quickPicks.get().length;
    from.current[depth] = item.key;
    const settle = () => void (quickPicks.get().length <= depth && onClose());
    const work = item.run?.();
    return work instanceof Promise ? work.then(settle) : settle();
  };

  return (
    <Popover open onOpenChange={(open) => !open && onClose()}>
      <PopoverContent
        // On narrow screens it spans the top bar instead of the search button.
        anchor={compact ? (anchor.current?.closest("header") ?? anchor.current) : anchor.current}
        side="bottom"
        // Covers the search box, so it reads as the box opening up.
        sideOffset={compact ? 4 : -28}
        // Opened and closed constantly, so it doesn't fade out like other popups.
        className={
          compact
            ? "motion-instant w-[calc(var(--anchor-width)-1rem)] max-w-none gap-0 p-0"
            : "motion-instant w-(--anchor-width) min-w-96 gap-0 p-0"
        }
        aria-label="Command palette"
      >
        <CommandRoot
          controller={command}
          filter={false}
          status={pick?.loading ? "loading" : "idle"}
          query={query}
          onQueryChange={setQuery}
          defaultPages={pages}
          onPagesChange={(next) => {
            while (quickPicks.get().length > next.length) quickPicks.pop();
          }}
          onValueChange={(key, { reason }) => {
            // Opening highlights an item on its own; that isn't the user moving to it.
            const moved =
              reason === "list-navigation" ||
              reason === "item-hover" ||
              (reason === "input-change" && !!query);
            if (moved) pick?.onHighlight?.(items.find((i) => i.key === key)?.source);
          }}
          onAction={(key) => run(items.find((i) => i.key === key))}
        >
          <CommandInput
            autoFocus
            placeholder={pick ? (pick.placeholder ?? pick.title) : (PLACEHOLDERS[query] ?? "")}
            aria-label={pick?.title ?? "Search"}
            onKeyDown={(event) => {
              if (event.key !== "Escape") return;
              event.preventDefault();
              event.stopPropagation();
              onClose();
            }}
          />
          {pick?.loading && (
            <div role="progressbar" aria-label="Loading" className="sp-loading-line" />
          )}
          <CommandEmpty>{(state) => (state.empty || state.loading ? empty : null)}</CommandEmpty>
          <CommandList ref={listRef} className="max-h-[min(24rem,60dvh)]">
            {groups.map((group, i) => (
              <CommandGroup key={group}>
                {i > 0 && <CommandSeparator />}
                {(groups.length > 1 || pick) && <CommandLabel>{group}</CommandLabel>}
                {items
                  .filter((item) => item.group === group)
                  .map((item) => (
                    <CommandItem
                      key={item.key}
                      value={item.key}
                      label={item.label}
                      disabledWhy={item.disabledWhy}
                      icon={item.media ?? (item.icon ? <item.icon /> : <RiArrowRightSLine />)}
                    >
                      <span className="truncate">
                        <Matched text={item.label} query={typed} mode="fuzzy" />
                      </span>
                      {item.checked && <RiCheckLine aria-label="Current" />}
                      {item.detail && <span className="truncate text-muted-fg">{item.detail}</span>}
                      {item.keys && (
                        <KbdGroup className="ml-auto">
                          {item.keys.map((k) => (
                            <Kbd key={k}>{k}</Kbd>
                          ))}
                        </KbdGroup>
                      )}
                    </CommandItem>
                  ))}
              </CommandGroup>
            ))}
          </CommandList>
        </CommandRoot>
      </PopoverContent>
    </Popover>
  );
}
