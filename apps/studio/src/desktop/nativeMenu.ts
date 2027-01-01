import type { CheckMenuItem, Menu, MenuItem, Submenu } from "@tauri-apps/api/menu";
import { COMMIT, COPYRIGHT, DESCRIPTION, VERSION } from "./aboutInfo.ts";
import type { MenuNode } from "./menuModel.ts";

type Updatable = MenuItem | CheckMenuItem | Submenu;
interface Shown {
  item: Updatable;
  text: string;
  enabled: boolean;
  checked?: boolean;
}

const handlers = new Map<string, () => void>();
let menu: Menu | null = null;
interface Top {
  submenu: Submenu;
  signature: string;
  owned: { close: () => Promise<void> }[];
  shown: Map<string, Shown>;
  size: number;
}
let tops: Top[] = [];
let signature = "";
let shown = new Map<string, Shown>();
let pending: MenuNode[] | null = null;
let syncing = false;

// A menu's shape decides when to refill it; text, enabled and checked are patched in place.
function shape(nodes: MenuNode[]): string {
  return nodes
    .map((n) =>
      n.kind === "native"
        ? n.item
        : n.kind === "submenu"
          ? `${n.id}[${shape(n.items)}]`
          : `${n.kind}:${n.id}:${n.kind === "item" ? (n.accelerator ?? "") : ""}`,
    )
    .join(",");
}

function collectHandlers(nodes: MenuNode[]) {
  for (const n of nodes) {
    if (n.kind === "submenu") collectHandlers(n.items);
    else if (n.kind !== "native" && n.run) handlers.set(n.id, n.run);
  }
}

let afterAction: (() => void) | null = null;

/** Called after a menu item runs, since its command may change what's enabled. */
export function onMenuAction(callback: (() => void) | null) {
  afterAction = callback;
}

const action = (id: string) => {
  handlers.get(id)?.();
  afterAction?.();
};

async function create(
  api: typeof import("@tauri-apps/api/menu"),
  node: MenuNode,
  into: Map<string, Shown>,
  created: { close: () => Promise<void> }[],
) {
  const item = await make(api, node, into, created);
  created.push(item);
  return item;
}

async function make(
  api: typeof import("@tauri-apps/api/menu"),
  node: MenuNode,
  into: Map<string, Shown>,
  created: { close: () => Promise<void> }[],
) {
  switch (node.kind) {
    case "native": {
      const item =
        node.item === "About"
          ? {
              About: {
                name: "Sprocket",
                version: VERSION,
                ...(COMMIT && { shortVersion: COMMIT }),
                copyright: COPYRIGHT,
                credits: DESCRIPTION,
              },
            }
          : node.item;
      return api.PredefinedMenuItem.new({ item, text: node.text });
    }
    case "item": {
      const item = await api.MenuItem.new({
        id: node.id,
        text: node.text,
        enabled: node.enabled,
        accelerator: node.accelerator,
        action,
      });
      into.set(node.id, { item, text: node.text, enabled: node.enabled });
      return item;
    }
    case "check": {
      const item = await api.CheckMenuItem.new({
        id: node.id,
        text: node.text,
        enabled: node.enabled,
        checked: node.checked,
        action,
      });
      into.set(node.id, { item, text: node.text, enabled: node.enabled, checked: node.checked });
      return item;
    }
    case "submenu": {
      const items = await Promise.all(node.items.map((child) => create(api, child, into, created)));
      const item = await api.Submenu.new({ id: node.id, text: node.text, items });
      into.set(node.id, { item, text: node.text, enabled: true });
      return item;
    }
  }
}

async function patch(nodes: MenuNode[]) {
  const updates: Promise<void>[] = [];
  const visit = (list: MenuNode[]) => {
    for (const n of list) {
      if (n.kind === "native") continue;
      const was = shown.get(n.id);
      if (!was) continue;
      if (was.text !== n.text) {
        was.text = n.text;
        updates.push(was.item.setText(n.text));
      }
      if (n.kind === "submenu") {
        visit(n.items);
        continue;
      }
      if (was.enabled !== n.enabled) {
        was.enabled = n.enabled;
        updates.push(was.item.setEnabled(n.enabled));
      }
      if (n.kind === "check" && was.checked !== n.checked) {
        was.checked = n.checked;
        updates.push((was.item as CheckMenuItem).setChecked(n.checked));
      }
    }
  };
  visit(nodes);
  await Promise.all(updates);
}

async function build(
  api: typeof import("@tauri-apps/api/menu"),
  nodes: MenuNode[],
  into: Map<string, Shown>,
) {
  const created: { close: () => Promise<void> }[] = [];
  const items = await Promise.all(nodes.map((n) => create(api, n, into, created)));
  return { items, created };
}

// Swaps one top-level menu's contents, since setting a new app menu redraws the whole bar.
async function refill(
  api: typeof import("@tauri-apps/api/menu"),
  top: Top,
  node: Extract<MenuNode, { kind: "submenu" }>,
) {
  const into = new Map<string, Shown>();
  const { items, created } = await build(api, node.items, into);
  // Each removed item comes back as a new handle, so close it too.
  for (let i = 0; i < top.size; i++) await (await top.submenu.removeAt(0))?.close();
  await top.submenu.append(items);
  for (const key of top.shown.keys()) shown.delete(key);
  for (const [key, value] of into) shown.set(key, value);
  const old = top.owned;
  // The top submenu stays in the menu bar; closing it would leave a dead id for the next refill.
  top.owned = created;
  top.shown = into;
  top.size = node.items.length;
  top.signature = shape(node.items);
  await Promise.all(old.map((r) => r.close()));
}

async function apply(nodes: MenuNode[]) {
  const next = nodes.map((n) => (n.kind === "submenu" ? n.id : "?")).join(",");
  const api = await import("@tauri-apps/api/menu");
  if (menu && next === signature) {
    for (const [i, node] of nodes.entries()) {
      if (node.kind === "submenu" && shape(node.items) !== tops[i].signature)
        await refill(api, tops[i], node);
    }
    return patch(nodes);
  }
  const into = new Map<string, Shown>();
  const nextTops: Top[] = [];
  for (const node of nodes) {
    if (node.kind !== "submenu") throw new Error("The menubar holds only submenus");
    const own = new Map<string, Shown>();
    const { items, created } = await build(api, node.items, own);
    const submenu = await api.Submenu.new({ id: node.id, text: node.text, items });
    for (const [key, value] of own) into.set(key, value);
    into.set(node.id, { item: submenu, text: node.text, enabled: true });
    nextTops.push({
      submenu,
      signature: shape(node.items),
      owned: created,
      shown: own,
      size: node.items.length,
    });
  }
  const built = await api.Menu.new({ items: nextTops.map((t) => t.submenu) });
  await built.setAsAppMenu();
  // Registering it lets macOS add Fill, Center, Tile and the open-window list.
  const windows = into.get("window")?.item;
  if (windows instanceof api.Submenu) await windows.setAsWindowsMenuForNSApp();
  const old = [...tops.flatMap((t) => [...t.owned, t.submenu]), ...(menu ? [menu] : [])];
  menu = built;
  tops = nextTops;
  signature = next;
  shown = into;
  await Promise.all(old.map((r) => r.close()));
}

/** Sets the macOS menubar to `nodes`. Calls made while one is applying collapse into the last. */
export function syncNativeMenu(nodes: MenuNode[]) {
  handlers.clear();
  collectHandlers(nodes);
  pending = nodes;
  if (!syncing) void drain();
}

async function drain() {
  syncing = true;
  try {
    while (pending) {
      const nodes = pending;
      pending = null;
      await apply(nodes);
    }
  } catch (error) {
    console.error("Failed to update the menu bar", error);
  } finally {
    syncing = false;
  }
}
