import { takesAssets } from "../../../project/assetDrop.ts";
import { cn } from "@sprocket/ui/lib/utils";
import { useState } from "react";
import {
  anchorPoint,
  modifiersOf,
  isA,
  locateNode,
  nodeSpec,
  PROJECT_SETTINGS,
  settingsOf,
  type SceneNode,
} from "../../../project/model.ts";
import { droppedAssetId, droppedAssetIds, hasAssetDrag } from "../../../project/assets.ts";
import { store, useStudio } from "../../../project/store.ts";
import { seenBy } from "../../../project/editState.ts";
import { copyOf, spawnedNow } from "../../../project/spawned.ts";
import { placedChildren } from "../../../project/session.ts";
import { maskClip } from "../../../project/mask.ts";
import { defaultsOf } from "../../../project/style.ts";
import { useSetting } from "../../../settings.ts";
import { changeProps } from "../changeProps.ts";
import { emitSignal } from "../runner.ts";
import { NestedScene } from "../NestedScene.tsx";
import { emptyText } from "../screen/emptyText.ts";
import { isInsideInstance } from "../../../project/instances.ts";
import { useLiveGroup } from "../liveGroup.ts";
import { enterGroup, selectionOf } from "../groupEdit.ts";
import { ColliderLayer } from "../ColliderLayer.tsx";
import { colliderEditing } from "../colliderLayer.ts";
import { type Shown, type StagePass } from "../drawPlan.ts";
import { useAnchorPoints, useOverlay } from "../sceneViews.ts";
import { useDrawn } from "../viewZoom.ts";
import { useAnimationPreview } from "../animationPreview.ts";
import { useNodePicked } from "../nodeSelection.ts";
import { transform } from "./gesture.ts";
import { hasOutline, text2DStyle } from "./textStyle.ts";
import { wrapperOf, drag } from "./playDrag.ts";
import { typingIn } from "./typing.ts";
import { measure } from "./measure.ts";
import { AnchorMark, Gizmo, MoveArrows, HiddenMark } from "./Gizmo.tsx";
import { spriteAnimations, previewPose } from "./animations.ts";
import { CameraMark, CameraOverlay } from "./CameraOverlay.tsx";
import { SpriteBody, AnimatedBody, MaskBody, ShapeBody } from "./bodies.tsx";

/** A node on the game screen, like Godot's canvas: a 2D node draws at its spot, a control draws
 * with its top left on its parent's spot (or over the whole screen at the top), and a plain node
 * draws its children. As in Godot, a control in a 2D node is anchored to a screen-sized box there,
 * so one set to fill covers the screen. */
export function ScreenChild({
  shown: s,
  selectedId,
  top = false,
  layer,
  pass,
}: {
  shown: Shown;
  selectedId?: string;
  /** Right on the screen, not inside a 2D node. */
  top?: boolean;
  /** With a camera, the world moves under the controls on the screen (a HUD), so each draws apart. */
  layer?: "world" | "screen";
  /** One draw layer's pass; without one, everything draws. */
  pass?: StagePass;
}) {
  const clones = useStudio((st) => seenBy(st, selectedId !== undefined).clones);
  const settings = useStudio((st) => st.project.settings);
  const { node } = s;
  const liveId = s.ids?.[node.id] ?? node.id;
  const enabled = useStudio(
    (st) => (seenBy(st, selectedId !== undefined).live?.[liveId] ?? node.props).enabled !== false,
  );
  const drawn = useDrawn(enabled, selectedId !== undefined);
  if (pass && !pass.walk.has(liveId)) return null;
  if (isA(node.type, "Node2D"))
    return layer === "screen" ? null : (
      <Node2DView node={node} selectedId={selectedId} group={s.group} ids={s.ids} pass={pass} />
    );
  if (isA(node.type, "Control"))
    return layer === "world" || (pass && !pass.draw.has(liveId)) ? null : (
      <div
        className={cn(
          "pointer-events-none absolute text-[15px] text-white scheme-dark *:pointer-events-auto",
          top ? "inset-0" : "top-0 left-0 flex items-start",
        )}
        style={
          top
            ? undefined
            : {
                width: Number(settingsOf(PROJECT_SETTINGS, settings).width),
                height: Number(settingsOf(PROJECT_SETTINGS, settings).height),
              }
        }
      >
        <NestedScene node={node} selectedId={selectedId} group={s.group} ids={s.ids} />
      </div>
    );
  if (!drawn) return null;
  // Read like a layers panel: the first child draws on top.
  return placedChildren(node, s.group, s.ids, clones)
    .toReversed()
    .map((c) => (
      <ScreenChild
        key={c.key}
        shown={c}
        selectedId={selectedId}
        top={top}
        layer={layer}
        pass={pass}
      />
    ));
}

export function Node2DView({
  node,
  selectedId,
  group,
  ids,
  pass,
}: {
  node: SceneNode;
  selectedId?: string;
  group: string;
  ids?: Record<string, string>;
  pass?: StagePass;
}) {
  const liveId = ids?.[node.id] ?? node.id;
  const editing = selectedId !== undefined;
  const live = useStudio((s) => seenBy(s, editing).live?.[liveId]);
  const clones = useStudio((s) => seenBy(s, editing).clones);
  const arrows = useSetting("scene.moveArrows");
  const opaqueHidden = useSetting("scene.opaqueHidden");
  const gizmos = useOverlay("gizmos");
  const showCamera = useOverlay("camera");
  const anchorPoints = useAnchorPoints();
  const typing = typingIn.useValue() === node.id;
  const setTyping = (on: boolean) => typingIn.set(on ? node.id : null);
  const [assetOver, setAssetOver] = useState(false);
  const editId = colliderEditing.useValue();
  const preview = useAnimationPreview(node.id);
  const picked = useNodePicked(node.id);
  // Its running subscene is being used right in the Scene view.
  const used = useLiveGroup() === node.id;
  const base = { ...defaultsOf(node.type), ...(live ?? node.props) };
  const p = editing && !live ? { ...base, ...previewPose(node, preview, base) } : base;
  const on = p.visible !== false && p.enabled !== false;
  const drawn = useDrawn(on, editing);
  if (!isA(node.type, "Node2D")) return null;
  const selected = node.id === selectedId;
  if (!drawn) return null;
  const pressable = nodeSpec(node.type).signals.some((s) => s.name === "pressed");
  const draggable = modifiersOf(node).includes("Draggable") && p["draggable.enabled"] !== false;
  const press = (e: React.PointerEvent) => {
    if (typing) return e.stopPropagation();
    // Inside a placed scene, a press picks up the instance; its insides change in their own scene.
    if (editing && isInsideInstance(node.id)) {
      const top = selectionOf(node.id);
      const owner = spawnedNow(store.state, top) ?? locateNode(store.state.project, top)?.node;
      const wrapper = document.querySelector<HTMLElement>(`[data-node="${CSS.escape(top)}"]`);
      if (owner && wrapper) transform(e, "move", owner, wrapper);
      return;
    }
    if (editing) return transform(e, "move", node, wrapperOf(e));
    if (pressable) {
      e.stopPropagation();
      emitSignal(node.name, "pressed", [], group, node.id);
    }
    if (draggable) drag(e, node, liveId, group, p);
  };
  const children = placedChildren(node, group, ids, clones);
  const scaleX = Number(p.scaleX ?? 1);
  const scaleY = Number(p.scaleY ?? 1);
  const scale = Math.max(Math.abs(scaleX), Math.abs(scaleY));
  const rotation = Number(p.rotation);
  // Scrolling less than the camera, it's carried along by the rest: 0 stays put on the screen.
  const lag = 1 - (Number(p.scroll ?? 1) || 0);
  // In a pass, the node draws its body only on its own layer, and its handles in the last pass.
  const own = !pass || pass.draw.has(liveId);
  const handles =
    (!pass || !!pass.gizmo) &&
    editing &&
    selected &&
    !typing &&
    !used &&
    node.type !== "Group2D" &&
    node.type !== "Camera2D";
  // With a Collider, only its shape takes presses while running; the editor still grabs the whole node.
  const hitbox = modifiersOf(node).includes("Collider");
  const shaping = editId === node.id;
  const anchor = anchorPoint(p.anchor);
  const marked = own && !on && editing;
  const pinned =
    editing &&
    !typing &&
    node.type !== "Camera2D" &&
    (selected
      ? anchorPoints !== "off" && (!pass || !!pass.gizmo)
      : anchorPoints === "all" && own && !isInsideInstance(node.id));
  const ownScale = Math.max(Math.abs(scaleX), Math.abs(scaleY)) || 1;
  // A selected camera's view draws over every layer, with the other handles.
  const cameraHere =
    node.type === "Camera2D" && editing && showCamera && (selected ? !pass || !!pass.gizmo : own);
  const takes = editing && takesAssets(node) && !copyOf(node.id);
  const look = cn(
    "absolute select-none",
    hitbox && !editing && "pointer-events-none",
    editing && !typing && "cursor-move",
    draggable && !editing && "cursor-grab active:cursor-grabbing",
    assetOver && "outline-2 outline-offset-2 outline-primary",
    selected && node.type === "Group2D" && "outline-2 outline-offset-2 outline-info",
    editing &&
      picked &&
      (selected
        ? "outline-2 outline-offset-1 outline-info"
        : "outline-1 outline-offset-1 outline-info"),
  );

  let body: React.ReactNode = null;
  if (node.type === "Sprite") {
    const animations = spriteAnimations(node);
    body = animations.some((a) => a.name === p.animation) ? (
      <AnimatedBody name={node.name} p={p} animations={animations} />
    ) : (
      <SpriteBody name={node.name} p={p} />
    );
  } else if (node.type === "Text2D") {
    const done = (el: HTMLElement, save: boolean) => {
      setTyping(false);
      const text = el.innerText;
      if (save && text !== String(p.text)) changeProps(node.id, { text });
      else el.innerText = String(p.text);
    };
    const outlined = hasOutline(p) && !typing;
    const letters = (
      <span
        contentEditable={typing ? "plaintext-only" : undefined}
        suppressContentEditableWarning
        ref={(el) => {
          if (!el || !typing || document.activeElement === el) return;
          el.focus();
          getSelection()?.selectAllChildren(el);
        }}
        onBlur={(e) => typing && done(e.currentTarget, true)}
        onKeyDown={(e) => {
          if (!typing) return;
          e.stopPropagation();
          if (e.key === "Escape") done(e.currentTarget, false);
          else if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            e.currentTarget.blur();
          }
        }}
        data-text
        className={cn(
          "block outline-none",
          outlined && "relative",
          emptyText(p, { editing, typing, inGame: true }),
          typing && "cursor-text select-text",
        )}
        style={text2DStyle(p, outlined ? "letters" : undefined)}
      >
        {String(p.text)}
      </span>
    );
    body = outlined ? (
      <>
        <span
          aria-hidden
          data-outline
          className="pointer-events-none absolute inset-0 block"
          style={{ ...text2DStyle(p, "outline"), width: undefined, maxWidth: undefined }}
        >
          {String(p.text)}
        </span>
        {letters}
      </>
    ) : (
      letters
    );
  } else if (node.type === "Camera2D") {
    body = editing ? <CameraMark id={node.id} scale={scale} /> : null;
  } else if (node.type === "Shape2D") {
    body = <ShapeBody p={p} />;
  } else if (node.type === "Mask2D") {
    body = editing ? <MaskBody p={p} /> : null;
  }

  return (
    <div
      data-node={node.id}
      data-name={node.name}
      data-node-2d
      data-unpickable={node.unpickable || undefined}
      onDoubleClick={
        editing
          ? (e) => {
              if (enterGroup(node.id)) e.stopPropagation();
              else if (node.type === "Text2D") {
                e.stopPropagation();
                setTyping(true);
              }
            }
          : undefined
      }
      className="absolute size-0"
      style={{
        left: Number(p.x),
        top: Number(p.y),
        // Its own layer, carried by a transform, so a moving camera doesn't repaint big backdrops.
        ...(lag && {
          transform: `translate(calc(var(--view-x, 0px) * ${lag}), calc(var(--view-y, 0px) * ${lag}))`,
          willChange: "transform",
        }),
        "--r": rotation,
        "--sx": scaleX,
        "--sy": scaleY,
        "--asx": Math.abs(scaleX),
        "--asy": Math.abs(scaleY),
      }}
    >
      <div
        className="absolute size-0"
        style={{
          transform: "rotate(calc(var(--r) * 1deg)) scale(var(--sx), var(--sy))",
          opacity: Number(p.opacity ?? 1) * (on || opaqueHidden ? 1 : 0.4),
          // The handles of a node inside stay whole.
          ...(node.type === "Mask2D" && !pass?.gizmo && { clipPath: maskClip(p) }),
        }}
      >
        {own && body && (
          <span
            data-pick
            ref={editing && selected ? measure : undefined}
            className={look}
            style={{ translate: `${-anchor.x * 100}% ${-anchor.y * 100}%` }}
            onPointerDown={editing || ((pressable || draggable) && !hitbox) ? press : undefined}
            onDragOver={
              takes
                ? (e) => {
                    if (!hasAssetDrag(e)) return;
                    e.preventDefault();
                    e.dataTransfer.dropEffect = "copy";
                    setAssetOver(true);
                  }
                : undefined
            }
            onDragLeave={() => setAssetOver(false)}
            onDrop={
              takes
                ? (e) => {
                    setAssetOver(false);
                    const dropped = droppedAssetId(e);
                    if (!dropped) return;
                    e.preventDefault();
                    store.dropAsset(node.id, dropped, undefined, droppedAssetIds(e));
                  }
                : undefined
            }
          >
            {body}
            {marked && <HiddenMark id={node.id} own={ownScale} />}
          </span>
        )}
        {own && hitbox && (
          <ColliderLayer
            node={node}
            p={p}
            editing={editing}
            selected={selected}
            onPress={pressable || draggable ? press : undefined}
            part={pass ? "body" : undefined}
          />
        )}
        {pass?.gizmo && hitbox && handles && (
          <ColliderLayer node={node} p={p} editing={editing} selected={selected} part="handles" />
        )}
        {children.toReversed().map((s) => (
          <ScreenChild
            key={s.key}
            shown={s}
            selectedId={used ? undefined : selectedId}
            pass={pass}
          />
        ))}
        {handles &&
          !body &&
          [
            [0, 0],
            [100, 0],
            [0, 100],
          ].map(([x, y]) => (
            <span
              key={`${x},${y}`}
              data-probe
              aria-hidden
              className="absolute size-0"
              style={{ left: x, top: y }}
            />
          ))}
      </div>
      {marked && !body && <HiddenMark id={node.id} own={ownScale} />}
      {cameraHere && <CameraOverlay node={node} p={p} selected={selected} />}
      {handles && !shaping && gizmos && !picked && (
        <Gizmo node={node} tree={!body} marked={anchorPoints !== "off"} />
      )}
      {pinned && <AnchorMark id={node.id} selected={selected} />}
      {handles && !shaping && arrows && <MoveArrows node={node} />}
    </div>
  );
}
