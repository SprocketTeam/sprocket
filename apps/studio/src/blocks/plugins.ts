import { CrossTabCopyPaste } from "@blockly/plugin-cross-tab-copy-paste";
import { Minimap } from "@blockly/workspace-minimap";
import * as Blockly from "blockly/core";
import { internals } from "./patch.ts";
import { installTooltips } from "./tooltip.ts";
import { weighMenuItems } from "./workspace.ts";

// The studio's own multi-select copy/cut/paste/duplicate shortcuts.
const STUDIO_SHORTCUTS = [
  "sprocket_copy_selection",
  "sprocket_cut_selection",
  "sprocket_paste_selection",
  "sprocket_duplicate_selection",
];

function installCrossTab() {
  // Blockly's registry outlives this module when HMR reloads it.
  if (Blockly.ContextMenuRegistry.registry.getItem("blockCopyToStorage")) return;
  Object.assign(Blockly.Msg, { CROSS_TAB_COPY: "Copy", CROSS_TAB_PASTE: "Paste" });
  const { registry } = Blockly.ShortcutRegistry;
  const own = STUDIO_SHORTCUTS.flatMap((name) => registry.getRegistry()[name] ?? []);
  for (const item of own) registry.unregister(item.name);
  new CrossTabCopyPaste().init({ contextMenu: true, shortcut: true });
  weighMenuItems();
  // Registered last so they run first and keep multi-select; a single block falls through.
  for (const item of own) registry.register(item);
}

// Members the plugin declares private.
type Private = {
  primaryScroll(e: PointerEvent): void;
  mirror(e: Blockly.Events.Abstract): void;
};

type Region = {
  rect: SVGRectElement | null;
  svgGroup: SVGGElement | null;
  update(): void;
};

// The plugin fits only the blocks, so a view bigger than the script covered the whole map and
// showed nothing. This fits the blocks and the view together, so the view box is always in it.
class StudioMinimap extends Minimap {
  private scale = 1;
  private offset = { x: 0, y: 0 };
  private panning = false;
  private outline: SVGRectElement | null = null;

  get mini() {
    return this.minimapWorkspace;
  }

  // The plugin keeps mirroring events and resizing into a disposed workspace otherwise.
  release() {
    this.dispose();
    this.minimapWorkspace = null;
  }

  override init() {
    super.init();
    const mini = this.minimapWorkspace!;
    const region = internals<Region>(this.focusRegion!);
    mini.zoomToFit = () => this.fit();
    region.update = () => this.fit();
    const plugin = internals<Private>(this);
    plugin.primaryScroll = (e) => this.panTo(e);
    // Events Blockly queued before the map copied the script would add those blocks a second time.
    const mirror = plugin.mirror.bind(this);
    plugin.mirror = (e) => {
      const id = (e as Blockly.Events.BlockBase).blockId;
      const there = !!id && !!this.minimapWorkspace?.getBlockById(id);
      if (id && (e.type === Blockly.Events.BLOCK_CREATE) === there) return;
      mirror(e);
    };
    mini.getInjectionDiv().addEventListener(
      "contextmenu",
      (e) => {
        e.preventDefault();
        e.stopPropagation();
        menus.get(this.primaryWorkspace)?.(e.clientX, e.clientY);
      },
      true,
    );
    this.outline = Blockly.utils.dom.createSvgElement(
      Blockly.utils.Svg.RECT,
      { class: "sp-minimap-view", rx: 3, ry: 3 },
      region.svgGroup,
    );
  }

  fit() {
    const mini = this.minimapWorkspace;
    const region = this.focusRegion && internals<Region>(this.focusRegion);
    if (!mini || !region?.rect || !this.outline) return;
    const metrics = this.primaryWorkspace.getMetricsManager();
    const view = metrics.getViewMetrics(true);
    if (!this.panning) {
      const content = metrics.getContentMetrics(true);
      const empty = content.width === 0 && content.height === 0;
      const left = empty ? view.left : Math.min(view.left, content.left);
      const top = empty ? view.top : Math.min(view.top, content.top);
      const right = Math.max(
        view.left + view.width,
        empty ? -Infinity : content.left + content.width,
      );
      const bottom = Math.max(
        view.top + view.height,
        empty ? -Infinity : content.top + content.height,
      );
      const svg = mini.getMetricsManager().getSvgMetrics();
      const pad = 4;
      const scale = Math.min(
        (svg.width - pad * 2) / (right - left),
        (svg.height - pad * 2) / (bottom - top),
      );
      if (!Number.isFinite(scale) || scale <= 0) return;
      this.scale = scale;
      this.offset = {
        x: (svg.width - (right - left) * scale) / 2 - left * scale,
        y: (svg.height - (bottom - top) * scale) / 2 - top * scale,
      };
      mini.setScale(scale);
      mini.translate(this.offset.x, this.offset.y);
    }
    const box = {
      transform: `translate(${view.left * this.scale + this.offset.x},${view.top * this.scale + this.offset.y})`,
      width: String(view.width * this.scale),
      height: String(view.height * this.scale),
    };
    for (const rect of [region.rect, this.outline])
      for (const [name, value] of Object.entries(box)) rect.setAttribute(name, value);
  }

  // Centers the canvas on the point; the map holds still until the press ends so it doesn't slide.
  private panTo(e: PointerEvent) {
    const mini = this.minimapWorkspace;
    if (!mini) return;
    if (!this.panning) {
      this.panning = true;
      const end = () => {
        window.removeEventListener("pointerup", end, true);
        this.panning = false;
        this.fit();
      };
      window.addEventListener("pointerup", end, true);
    }
    const bounds = mini.getParentSvg().getBoundingClientRect();
    const x = (e.clientX - bounds.left - this.offset.x) / this.scale;
    const y = (e.clientY - bounds.top - this.offset.y) / this.scale;
    const primary = this.primaryWorkspace;
    const view = primary.getMetricsManager().getViewMetrics(true);
    const dx = x - (view.left + view.width / 2);
    const dy = y - (view.top + view.height / 2);
    primary.scroll(primary.scrollX - dx * primary.scale, primary.scrollY - dy * primary.scale);
  }
}

const minimaps = new WeakMap<Blockly.WorkspaceSvg, StudioMinimap>();
const menus = new WeakMap<Blockly.WorkspaceSvg, (x: number, y: number) => void>();

/** What a right-click on the workspace's minimap does; given the screen point. */
export function onMinimapMenu(
  workspace: Blockly.WorkspaceSvg,
  show: ((x: number, y: number) => void) | null,
) {
  if (show) menus.set(workspace, show);
  else menus.delete(workspace);
}

function inner(workspace: Blockly.WorkspaceSvg) {
  return minimaps.get(workspace)?.mini ?? null;
}

export function setMinimap(workspace: Blockly.WorkspaceSvg, on: boolean, restart = false) {
  const existing = minimaps.get(workspace);
  if (!restart && on === !!existing) return;
  if (existing) {
    existing.release();
    minimaps.delete(workspace);
  }
  // The plugin finds its wrapper by id, which fails (or throws on odd ids) while the canvas is detached.
  if (!on || !workspace.getInjectionDiv().isConnected) return;
  const minimap = new StudioMinimap(workspace);
  minimap.init();
  minimaps.set(workspace, minimap);
  const mini = inner(workspace);
  if (!mini) return;
  mini.setTheme(workspace.getTheme());
  // It only mirrors changes from here on, so it starts with what's already there.
  Blockly.Events.disable();
  try {
    Blockly.serialization.workspaces.load(Blockly.serialization.workspaces.save(workspace), mini);
  } finally {
    Blockly.Events.enable();
  }
  fitMinimap(workspace);
}

export function fitMinimap(workspace: Blockly.WorkspaceSvg) {
  const mini = inner(workspace);
  if (!mini) return;
  Blockly.svgResize(mini);
  void Blockly.renderManagement.finishQueuedRenders().then(() => {
    if (inner(workspace) === mini) minimaps.get(workspace)?.fit();
  });
}

export function syncMinimapTheme(workspace: Blockly.WorkspaceSvg) {
  inner(workspace)?.setTheme(workspace.getTheme());
}

// Loading a script doesn't fire the events the minimap mirrors, so it starts over.
export function refreshMinimap(workspace: Blockly.WorkspaceSvg) {
  if (minimaps.has(workspace)) setMinimap(workspace, true, true);
}

export function installPlugins() {
  installCrossTab();
  installTooltips();
}
