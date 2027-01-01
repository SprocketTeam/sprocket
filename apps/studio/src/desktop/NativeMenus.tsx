import { useEffect, type ReactNode } from "react";
import type { MenuItem, Submenu, CheckMenuItem, PredefinedMenuItem } from "@tauri-apps/api/menu";
import { NativeMenusContext, type NativeMenuNode } from "@sprocket/ui/lib/native-menu";
import { useSetting } from "../settings.ts";
import { isDesktop } from "./platform.ts";
import { installPageMenu } from "./pageMenu.ts";
import { installMenuGuards, showSystemMenu } from "./systemMenu.ts";

type Api = typeof import("@tauri-apps/api/menu");
type Part = MenuItem | Submenu | CheckMenuItem | PredefinedMenuItem;

const MAC_MODIFIERS: Record<string, string> = { "⌘": "Cmd", "⌃": "Ctrl", "⌥": "Alt", "⇧": "Shift" };
const KEYS: Record<string, string> = {
  "↵": "Enter",
  "⏎": "Enter",
  "⌫": "Backspace",
  "⌦": "Delete",
  "⎋": "Escape",
  Esc: "Escape",
  "⇥": "Tab",
  "↑": "ArrowUp",
  "↓": "ArrowDown",
  "←": "ArrowLeft",
  "→": "ArrowRight",
  Del: "Delete",
};

// A shortcut as shown ("⌘⇧D", "Ctrl+D", "F2") back into a Tauri accelerator, when it reads as one.
function toAccelerator(shown: string): string | undefined {
  const parts: string[] = [];
  let rest = shown.trim();
  while (rest && MAC_MODIFIERS[rest[0]]) {
    parts.push(MAC_MODIFIERS[rest[0]]);
    rest = rest.slice(1);
  }
  const split = rest.length > 1 ? rest.split("+") : [rest];
  const key = split.pop();
  for (const part of split) {
    if (!/^(Ctrl|Control|Alt|Option|Shift|Cmd|Command|Super|Win)$/.test(part)) return undefined;
    parts.push(part);
  }
  if (!key) return undefined;
  const name = KEYS[key] ?? (key.length === 1 ? key.toUpperCase() : key);
  if (
    !/^([A-Z0-9]|F([1-9]|1\d|2[0-4])|Enter|Backspace|Delete|Escape|Tab|Space|Arrow(Up|Down|Left|Right))$/.test(
      name,
    )
  )
    return undefined;
  return [...parts, name].join("+");
}

async function build(
  api: Api,
  node: NativeMenuNode,
  made: { close: () => Promise<void> }[],
): Promise<Part> {
  const part = await (async (): Promise<Part> => {
    switch (node.kind) {
      case "separator":
        return api.PredefinedMenuItem.new({ item: "Separator" });
      case "label":
        return api.MenuItem.new({ text: node.text, enabled: false });
      case "submenu":
        return api.Submenu.new({
          text: node.text,
          enabled: node.enabled,
          items: await Promise.all(node.items.map((child) => build(api, child, made))),
        });
      case "item": {
        const base = { text: node.text, enabled: node.enabled, action: node.run };
        if (node.checked) return api.CheckMenuItem.new({ ...base, checked: true });
        const accelerator = node.shortcut && toAccelerator(node.shortcut);
        if (accelerator) {
          try {
            return await api.MenuItem.new({ ...base, accelerator });
          } catch {
            // Shown without the shortcut rather than not at all.
          }
        }
        return api.MenuItem.new(base);
      }
    }
  })();
  made.push(part);
  return part;
}

async function popup(nodes: NativeMenuNode[], at: { x: number; y: number }) {
  const result = await showSystemMenu(async (api, made) => {
    const items = await Promise.all(nodes.map((node) => build(api, node, made)));
    return api.Menu.new({ items });
  }, at);
  return result !== "failed";
}

/** Lets context menus and selects open as system menus, as the settings say. Desktop only. */
export function NativeMenusProvider({ children }: { children: ReactNode }) {
  const contextMenus = useSetting("desktop.nativeContextMenus");
  const selects = useSetting("desktop.nativeSelects");
  useEffect(() => {
    if (!isDesktop()) return;
    const stopGuards = installMenuGuards();
    const stopPageMenu = installPageMenu();
    // The studio remounts per workspace, so this also closes a menu left open when it switches.
    return () => {
      stopPageMenu();
      stopGuards();
    };
  }, []);
  if (!isDesktop()) return children;
  return (
    <NativeMenusContext.Provider value={{ contextMenus, selects, popup }}>
      {children}
    </NativeMenusContext.Provider>
  );
}
