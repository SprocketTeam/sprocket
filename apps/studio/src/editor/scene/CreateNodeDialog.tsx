import { RiArrowRightSLine, RiSearchLine } from "@remixicon/react";
import { cn } from "@sprocket/ui/lib/utils";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Button } from "@sprocket/ui/chrome/button";
import { listMove } from "@sprocket/ui/lib/list-keys";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@sprocket/ui/chrome/dialog";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@sprocket/ui/chrome/input-group";
import {
  canPlace,
  classChain,
  findNode,
  findParent,
  locateNode,
  isNodeType,
  NODE_CLASSES,
  nodeClass,
  nodeSpec,
  type NodeClassName,
  type NodeType,
} from "../../project/model.ts";
import { store } from "../../project/store.ts";
import { notify } from "../shell/notifications.ts";
import { showPanel } from "../shell/dock/dock.ts";
import { showMenuOpen } from "./sceneViews.ts";
import { NodeIcon } from "./NodeIcon.tsx";
import { createNodeRequest, otherKind, type CreateNodeMode } from "./createNodeDialog.ts";
import { useKept } from "../../ui/useKept.ts";

const RECENT_KEY = "sprocket:recent-nodes";

function recentTypes(): NodeType[] {
  try {
    const list = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]") as string[];
    return list.filter(isNodeType);
  } catch {
    return [];
  }
}

function rememberType(type: NodeType) {
  try {
    const list = [type, ...recentTypes().filter((t) => t !== type)].slice(0, 8);
    localStorage.setItem(RECENT_KEY, JSON.stringify(list));
  } catch {
    // A convenience; losing it is fine.
  }
}

// Canvas is set aside until editing inside one gets better; projects that have one still open.
const SET_ASIDE = new Set<NodeClassName>(["Canvas"]);
const CLASS_NAMES = (Object.keys(NODE_CLASSES) as NodeClassName[]).filter((c) => !SET_ASIDE.has(c));

const subclasses = (name: NodeClassName) =>
  CLASS_NAMES.filter((c) => nodeClass(c).extends === name);

interface Row {
  name: NodeClassName;
  depth: number;
  hasChildren: boolean;
}

function score(name: NodeClassName, needle: string): number {
  const lower = name.toLowerCase();
  if (lower === needle) return 4;
  if (lower.startsWith(needle)) return 3;
  if (lower.includes(needle)) return 2;
  const keywords = (nodeClass(name).keywords ?? []).join(" ").toLowerCase();
  if (keywords.includes(needle) || nodeClass(name).doc.toLowerCase().includes(needle)) return 1;
  return 0;
}

type Fits = (name: NodeClassName) => boolean;

function visibleRows(needle: string, collapsed: Set<string>, fits: Fits): Row[] {
  const matches = new Set(
    CLASS_NAMES.filter((c) => isNodeType(c) && fits(c) && (!needle || score(c, needle) > 0)),
  );
  // A match keeps the classes it extends, so it's still shown where it belongs.
  const shown = new Set([...matches].flatMap(classChain));
  const rows: Row[] = [];
  const visit = (name: NodeClassName, depth: number) => {
    if (!shown.has(name)) return;
    const children = subclasses(name).filter((c) => shown.has(c));
    rows.push({ name, depth, hasChildren: children.length > 0 });
    if (needle || !collapsed.has(name)) for (const child of children) visit(child, depth + 1);
  };
  visit("Node", 0);
  return rows;
}

function bestMatch(needle: string, fits: Fits): NodeType | undefined {
  let best: NodeType | undefined;
  let bestScore = 0;
  for (const name of CLASS_NAMES) {
    if (!isNodeType(name) || !fits(name)) continue;
    const s = score(name, needle);
    if (s > bestScore) [best, bestScore] = [name, s];
  }
  return best;
}

export function CreateNodeDialog() {
  const mode = useSyncExternalStore(createNodeRequest.subscribe, createNodeRequest.get, () => null);
  const shown = useKept(mode);
  return (
    <Dialog open={!!mode} onOpenChange={(open) => !open && createNodeRequest.set(null)}>
      <DialogContent size="large" className="sm:max-w-[min(52rem,calc(100%-4rem))]">
        {shown && <CreateNode mode={shown} />}
      </DialogContent>
    </Dialog>
  );
}

function sceneFor(mode: CreateNodeMode) {
  const { project } = store.state;
  return mode.kind === "change"
    ? locateNode(project, mode.nodeId)?.scene
    : (mode.afterId ?? mode.parentId)
      ? locateNode(project, (mode.afterId ?? mode.parentId)!)?.scene
      : store.currentScene();
}

// Any node goes anywhere (ADR 0011), so a scene only opens with the other kind's nodes folded away.
function startCollapsed(mode: CreateNodeMode): Set<string> {
  const root = sceneFor(mode)?.root;
  if (!root) return new Set();
  const other = otherKind(
    root,
    mode.kind === "change"
      ? (findParent(root, mode.nodeId)?.id ?? null)
      : (mode.afterId ?? mode.parentId),
  );
  const changing = mode.kind === "change" && findNode(root, mode.nodeId);
  return changing && classChain(changing.type).includes(other) ? new Set() : new Set([other]);
}

// Any node fits anywhere except where its parent can't hold children.
function fitsFor(mode: CreateNodeMode): Fits {
  const root = sceneFor(mode)?.root ?? null;
  let parent =
    mode.kind === "change"
      ? (findParent(root, mode.nodeId) ?? null)
      : mode.afterId
        ? mode.afterId === root?.id
          ? root
          : (findParent(root, mode.afterId) ?? root)
        : mode.parentId
          ? (findNode(root, mode.parentId) ?? root)
          : root;
  // Adding "inside" a leaf adds next to it, as the store does.
  if (mode.kind === "add" && !mode.afterId && parent && !nodeSpec(parent.type).canHaveChildren)
    parent = findParent(root, parent.id) ?? root;
  return (name) => isNodeType(name) && canPlace(parent ?? null, name);
}

function CreateNode({ mode }: { mode: CreateNodeMode }) {
  const changing =
    mode.kind === "change" ? locateNode(store.state.project, mode.nodeId)?.node : null;
  const [fits] = useState(() => fitsFor(mode));
  const [query, setQuery] = useState("");
  const [collapsed, setCollapsed] = useState(() => startCollapsed(mode));
  const [recent] = useState(() => recentTypes().filter(fits));
  const [selected, setSelected] = useState<NodeClassName>(() => {
    const folded = (type: NodeClassName) => classChain(type).some((c) => collapsed.has(c));
    const first = collapsed.has("Control") ? "Sprite" : "Container";
    return (
      changing?.type ??
      recent.find((t) => !folded(t)) ??
      (fits(first) ? first : undefined) ??
      CLASS_NAMES.find(fits) ??
      "Container"
    );
  });
  const listRef = useRef<HTMLUListElement>(null);
  const needle = query.trim().toLowerCase();
  const rows = useMemo(() => visibleRows(needle, collapsed, fits), [needle, collapsed, fits]);
  const choosable = rows.filter((r) => isNodeType(r.name));
  const canCreate = fits(selected);
  const isRoot = mode.kind === "add" && !store.currentScene()?.root;

  useEffect(() => {
    listRef.current
      ?.querySelector(`[data-name="${selected}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [selected]);

  const create = (type: NodeClassName = selected) => {
    if (createNodeRequest.get() !== mode || !isNodeType(type) || !fits(type)) return;
    rememberType(type);
    createNodeRequest.set(null);
    if (mode.kind === "change") store.changeNodeType(mode.nodeId, type);
    else store.addNode(mode.parentId, type, mode.afterId);
    if (type === "Camera2D") cameraTip();
  };

  const step = (by: number) => {
    const at = rows.findIndex((r) => r.name === selected);
    const next = rows[Math.max(0, Math.min(rows.length - 1, at + by))];
    if (next) setSelected(next.name);
  };

  // On the whole picker, so the keys work after clicking a row or a recent node too.
  const onKeyDown = (e: React.KeyboardEvent) => {
    const inSearch = e.target instanceof HTMLInputElement;
    const row = rows.find((r) => r.name === selected);
    const move = listMove(e);
    if (move === "first" || move === "last") {
      const end = rows.at(move === "first" ? 0 : -1);
      if (end) setSelected(end.name);
    } else if (e.key === "ArrowDown") step(1);
    else if (e.key === "ArrowUp") step(-1);
    else if (e.key === "Home" && !inSearch && rows[0]) setSelected(rows[0].name);
    else if (e.key === "End" && !inSearch && rows.at(-1)) setSelected(rows.at(-1)!.name);
    else if ((e.key === "ArrowRight" || e.key === "ArrowLeft") && !inSearch && !needle && row) {
      const open = !collapsed.has(row.name);
      if (e.key === "ArrowRight" && row.hasChildren && !open) toggle(row.name);
      else if (e.key === "ArrowLeft" && row.hasChildren && open) toggle(row.name);
      else if (e.key === "ArrowLeft" && row.depth > 0) {
        const parent = nodeClass(row.name).extends;
        if (parent) setSelected(parent as NodeClassName);
      } else if (e.key === "ArrowRight") step(1);
    } else if (e.key === "Enter" && !(e.target instanceof HTMLButtonElement)) create();
    else return;
    e.preventDefault();
  };

  // A recent node in a folded branch opens the branch, so the selection shows in the list.
  const pick = (type: NodeClassName) => {
    setSelected(type);
    const chain = classChain(type);
    if (chain.some((c) => collapsed.has(c)))
      setCollapsed((prev) => new Set([...prev].filter((c) => !chain.includes(c as NodeClassName))));
  };

  const toggle = (name: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });

  const title = changing
    ? `Change ${changing.name}'s type`
    : isRoot
      ? "Create Root Node"
      : "Create New Node";

  return (
    <>
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>
          Nodes are grouped by the class they extend, and get its properties and signals too.
        </DialogDescription>
      </DialogHeader>
      <div
        onKeyDown={onKeyDown}
        className="grid min-h-0 grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)_auto] md:grid-cols-[12rem_minmax(0,1fr)]"
      >
        <aside className="scroll-fade row-span-2 hidden min-h-0 overflow-auto border-r p-2 md:block">
          <h3 className="px-2 pb-1 text-[11px] font-semibold tracking-wide text-muted-fg uppercase">
            Recent
          </h3>
          {recent.length === 0 ? (
            <p className="px-2 text-xs text-muted-fg">Nodes you add show up here.</p>
          ) : (
            <ul>
              {recent.map((type) => (
                <li key={type}>
                  <button
                    type="button"
                    onClick={() => pick(type)}
                    onDoubleClick={() => create(type)}
                    className={cn(
                      "flex h-6 w-full items-center gap-1.5 rounded-sm px-2 text-xs hover:bg-accent/60",
                      selected === type && "bg-accent text-accent-fg",
                    )}
                  >
                    <NodeIcon type={type} />
                    {type}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </aside>
        <div className="flex min-h-0 flex-col">
          <div className="border-b p-2">
            <InputGroup className="h-8">
              <InputGroupAddon>
                <RiSearchLine />
              </InputGroupAddon>
              <InputGroupInput
                autoFocus
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  const best = bestMatch(e.target.value.trim().toLowerCase(), fits);
                  if (best && e.target.value.trim()) setSelected(best);
                }}
                placeholder="Search nodes"
                aria-label="Search nodes"
                aria-controls="node-classes"
              />
            </InputGroup>
          </div>
          <ul
            ref={listRef}
            id="node-classes"
            role="tree"
            aria-label="Node types"
            tabIndex={0}
            aria-activedescendant={`node-class-${selected}`}
            className="scroll-fade min-h-0 flex-1 overflow-auto py-1 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
          >
            {choosable.length === 0 && (
              <li className="px-3 py-2 text-xs text-muted-fg">No matches</li>
            )}
            {choosable.length > 0 &&
              rows.map(({ name, depth, hasChildren }) => {
                const abstract = !isNodeType(name);
                const open = needle || !collapsed.has(name);
                return (
                  <li
                    key={name}
                    id={`node-class-${name}`}
                    data-name={name}
                    role="treeitem"
                    aria-selected={selected === name}
                    aria-expanded={hasChildren ? !!open : undefined}
                    onClick={() => setSelected(name)}
                    onDoubleClick={() => create(name)}
                    style={{ paddingLeft: 6 + depth * 16 }}
                    className={cn(
                      "flex h-6 cursor-default items-center gap-1.5 pr-2 text-xs",
                      "hover:bg-accent/60",
                      abstract && "text-muted-fg",
                      selected === name && "bg-accent text-accent-fg hover:bg-accent",
                      needle && !abstract && score(name, needle) > 0 && "font-medium",
                    )}
                  >
                    <span
                      aria-hidden
                      onClick={(e) => {
                        e.stopPropagation();
                        if (!needle) toggle(name);
                      }}
                      className={cn(
                        "flex size-4 items-center justify-center",
                        !hasChildren && "invisible",
                      )}
                    >
                      <RiArrowRightSLine
                        className={cn("size-3 transition-transform", open && "rotate-90")}
                      />
                    </span>
                    <NodeIcon type={name} className={cn(abstract && "opacity-60")} />
                    {name}
                  </li>
                );
              })}
          </ul>
        </div>
        <Description name={selected} />
        <DialogFooter className="md:col-span-2">
          <Button variant="outline" onClick={() => createNodeRequest.set(null)}>
            Cancel
          </Button>
          <Button
            disabledWhy={
              canCreate
                ? undefined
                : isNodeType(selected)
                  ? `${selected} can't be added here.`
                  : `${selected} can't be added on its own. Pick a node that extends it.`
            }
            onClick={() => create()}
          >
            {changing ? "Change" : "Create"}
          </Button>
        </DialogFooter>
      </div>
    </>
  );
}

function Description({ name }: { name: NodeClassName }) {
  const spec = nodeSpec(name);
  const chain = classChain(name).slice(0, -1).reverse();
  return (
    <section aria-label="Description" className="min-h-28 border-t px-4 py-3 text-xs">
      <div className="flex items-center gap-1.5">
        <NodeIcon type={name} />
        <span className="font-medium">{name}</span>
        {chain.length > 0 && <span className="text-muted-fg">extends {chain.join(" > ")}</span>}
      </div>
      <p className="mt-1 text-muted-fg">{spec.doc}</p>
      {(spec.props.length > 0 || spec.signals.length > 0) && (
        <dl className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-0.5">
          {spec.props.length > 0 && (
            <>
              <dt className="text-muted-fg">Properties</dt>
              <dd className="truncate font-mono">{spec.props.map((p) => p.name).join(", ")}</dd>
            </>
          )}
          {spec.signals.length > 0 && (
            <>
              <dt className="text-muted-fg">Signals</dt>
              <dd className="truncate font-mono text-[var(--syntax-event)]">
                {spec.signals.map((s) => s.name).join(", ")}
              </dd>
            </>
          )}
        </dl>
      )}
    </section>
  );
}

const CAMERA_TIP = "sprocket:camera-tip";

// Once: the camera's view and the screen frame are toggled from the Scene's Show menu.
function cameraTip() {
  try {
    if (localStorage.getItem(CAMERA_TIP)) return;
    localStorage.setItem(CAMERA_TIP, "1");
  } catch {
    return;
  }
  notify({
    title: "Camera added",
    detail:
      "Its view and limits show while editing. Turn them, and the screen frame, on or off from Show.",
    actions: [
      {
        label: "Open Show",
        run: () => {
          showPanel("scene");
          requestAnimationFrame(() => showMenuOpen.set(true));
        },
      },
    ],
  });
}
