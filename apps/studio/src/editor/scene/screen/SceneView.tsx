import { takesAssets } from "../../../project/assetDrop.ts";
import type { Value } from "@sprocket/lang";
import { cn } from "@sprocket/ui/lib/utils";
import { Fragment, useContext } from "react";
import { allNodes, isA, nodeSpec, type PropValue, type SceneNode } from "../../../project/model.ts";
import { useSetting } from "../../../settings.ts";
import { store, useStudio } from "../../../project/store.ts";
import { seenBy } from "../../../project/editState.ts";
import { placedChildren } from "../../../project/session.ts";
import { isInsideInstance } from "../../../project/instances.ts";
import { useLiveGroup } from "../liveGroup.ts";
import { enterGroup, selectionOf } from "../groupEdit.ts";
import {
  emitSignal,
  inputValue,
  toggleItem,
  leaveBox,
  pressButton,
  pressEnter,
} from "../runner.ts";
import { spacesBefore } from "../../../project/paragraph.ts";
import { defaultsOf, inlineStyleOf, styleOf } from "../../../project/style.ts";
import { OutsideLink } from "../../../links/OutsideLink.tsx";
import { Node2DView } from "../node2d/Node2DView.tsx";
import { useNodePicked } from "../nodeSelection.ts";
import { setSceneView } from "../sceneSlot.ts";
import { AssetImg } from "../../../ui/AssetImg.tsx";
import { GameDialog } from "../GameDialog.tsx";
import { IconMark } from "../../../ui/IconMark.tsx";
import { useOverlay } from "../sceneViews.ts";
import { type Shown } from "../drawPlan.ts";
import { useDrawn, ViewZoom } from "../viewZoom.ts";
import { GameScreen } from "./GameScreen.tsx";
import { buttonLook } from "./buttonLook.ts";
import { OptionView } from "./OptionView.tsx";
import { PickerView } from "./PickerView.tsx";
import { ProgressFill } from "./ProgressFill.tsx";
import { SliderInput } from "./SliderInput.tsx";
import { px } from "./px.ts";
import { assetDropHandlers, editStyle } from "./editing.ts";
import { FOCUSABLE, useGameFocus } from "./gameFocus.ts";
import { moveAbsolute } from "./moveAbsolute.ts";
import { DrawsOutlines, editingText, fieldTyping, inlineProp, startTyping } from "./inlineEdit.ts";
import { InlineText } from "./InlineText.tsx";
import { emptyText } from "./emptyText.ts";

export function SceneView({
  node,
  selectedId,
  group = "",
  ids,
  inline,
}: {
  node: SceneNode;
  selectedId?: string;
  group?: string;
  ids?: Record<string, string>;
  /** In a Paragraph, and whether it puts spaces between its parts. */
  inline?: "spaced" | "joined";
}) {
  const liveId = ids?.[node.id] ?? node.id;
  // Edit mode (not playing): clicks select and nothing in the app responds.
  const editing = selectedId !== undefined;
  const live = useStudio((s) => seenBy(s, editing).live?.[liveId]);
  const clones = useStudio((s) => seenBy(s, editing).clones);
  const selected = node.id === selectedId;
  const picked = useNodePicked(node.id);
  const overlaid = useContext(DrawsOutlines);
  // outline-solid: the focus ring's outline-hidden would otherwise leave no style to draw with.
  const outline =
    !editing || overlaid
      ? ""
      : selected
        ? "outline-solid outline-2 outline-offset-2 outline-info"
        : picked
          ? "outline-solid outline-1 outline-offset-1 outline-info"
          : "";
  const typing = editingText.useValue() === node.id && editing;
  const select = (e: React.SyntheticEvent) => {
    if (!editing) return;
    e.stopPropagation();
    store.select(selectionOf(node.id));
  };
  const p = { ...defaultsOf(node.type), ...(live ?? node.props) };
  const on = p.visible !== false && p.enabled !== false;
  const drawn = useDrawn(on, editing);
  const zoom = useContext(ViewZoom);
  const opaqueHidden = useSetting("scene.opaqueHidden");
  const fieldError = useStudio((s) => {
    if (node.type !== "Field") return "";
    for (const n of allNodes(node)) {
      const error = n !== node && seenBy(s, editing).live?.[ids?.[n.id] ?? n.id]?.error;
      if (error) return String(error);
    }
    return "";
  });
  const focusable = FOCUSABLE.some((type) => isA(node.type, type));
  const showFocus = useOverlay("focus");
  const focus = useGameFocus(
    node,
    group,
    !editing && focusable && on,
    p.hasFocus === true,
    isA(node.type, "Clickable")
      ? true
      : isA(node.type, "Range") || node.type === "TextInput"
        ? "vertical"
        : false,
    // The selection outline wins while editing; both share the outline.
    editing && focusable && showFocus && !selected,
  );
  // Its running subscene is being used right in the Scene view.
  const used = useLiveGroup() === node.id;
  const shown: Shown[] = placedChildren(node, group, ids, clones);
  const inside =
    node.type === "Paragraph"
      ? p.spaces === false
        ? "joined"
        : "spaced"
      : node.type === "Node"
        ? inline
        : undefined;
  const spaces = useStudio((s) =>
    inside === "spaced"
      ? spacesBefore(
          shown,
          true,
          clones,
          (id, n) => seenBy(s, editing).live?.[id] ?? n.props,
        ).join()
      : "",
  ).split(",");
  const view = (s: Shown) => (
    <SceneView
      key={s.key}
      node={s.node}
      selectedId={used ? undefined : selectedId}
      group={s.group}
      ids={s.ids}
      inline={inside}
    />
  );
  const children = inside
    ? shown.map((s, i) => (
        <Fragment key={s.key}>
          {spaces[i] === "true" && " "}
          {view(s)}
        </Fragment>
      ))
    : shown.map(view);
  const emit = (signal: string, args: Value[] = []) =>
    !editing && emitSignal(node.name, signal, args, group, node.id);
  const change = (prop: string, value: PropValue, signal = "changed") => {
    if (!editing) inputValue(node.name, prop, value, signal, group, node.id);
  };
  const leave = () => !editing && leaveBox(node.name, group, node.id);
  const items = Array.isArray(p.items) ? p.items : [];

  // A 2D node on a page draws at its spot in its parent, in CSS pixels, like Godot's canvas.
  if (isA(node.type, "Node2D"))
    return <Node2DView node={node} selectedId={selectedId} group={group} ids={ids} />;
  if (isA(node.type, "Control") && !drawn) return null;
  // Buttons send down and up, so scripts can show a held look.
  const held = !editing && isA(node.type, "Clickable") && !p.disabled;
  const release = (e: React.PointerEvent<HTMLElement>) => {
    if (e.currentTarget.dataset.down === undefined) return;
    delete e.currentTarget.dataset.down;
    emit("up");
  };
  // Buttons send pressed themselves, and only when they're enabled.
  const sendsPressed =
    !isA(node.type, "Clickable") && nodeSpec(node.type).signals.some((s) => s.name === "pressed");
  const text = inline && (node.type === "Label" || node.type === "Link");
  const style =
    text && p.position !== "absolute" ? inlineStyleOf(node.type, p) : styleOf(node.type, p);
  const common = {
    "data-node": node.id,
    "data-name": node.name,
    "data-unpickable": node.unpickable || undefined,
    style: editing ? { ...editStyle(style), "--unzoom": 1 / (zoom || 1) } : style,
    onClick: (e: React.MouseEvent) => {
      select(e);
      if (sendsPressed) emit("pressed");
    },
    onDoubleClick: (e: React.MouseEvent) => {
      if (editing && (enterGroup(node.id) || startTyping(node.id, node.type, p)))
        e.stopPropagation();
    },
    onPointerDown:
      editing && p.position === "absolute" && !isInsideInstance(node.id)
        ? (e: React.PointerEvent) => {
            // A placed node inside this one moves itself; a node in its flow moves it once it's selected.
            if (e.defaultPrevented || used) return;
            const at = (e.target as Element).closest("[data-node]")?.getAttribute("data-node");
            if (at === node.id || selected || (at && selectionOf(at) === node.id))
              moveAbsolute(e, node, p);
          }
        : held
          ? (e: React.PointerEvent<HTMLElement>) => {
              if (e.button !== 0) return;
              e.currentTarget.dataset.down = "";
              emit("down");
            }
          : undefined,
    ...(!editing && {
      onPointerEnter: (e: React.PointerEvent) => e.pointerType === "mouse" && emit("hovered"),
      onPointerLeave: (e: React.PointerEvent<HTMLElement>) => {
        if (held) release(e);
        if (e.pointerType === "mouse") emit("unhovered");
      },
    }),
    ...(held && { onPointerUp: release, onPointerCancel: release }),
    title: String(p["tooltip.text"] ?? "") || undefined,
    "data-hidden": !on || undefined,
    ...(editing && takesAssets(node) && assetDropHandlers(node.id)),
  };
  const hiddenStyle = cn(
    !opaqueHidden && "data-hidden:opacity-40",
    editing && "hidden-mark",
    editing && p.position !== "absolute" && "data-hidden:relative",
    editing && !used && "cursor-default caret-transparent select-none",
    editing && p.position === "absolute" && "cursor-move",
    editing && "data-asset-over:outline-2 data-asset-over:outline-primary",
  );
  const pressable = !editing && "cursor-interactive select-none";
  // One ring on every focusable control, never the browser's own; the dark band keeps the amber
  // readable on light and dark games alike.
  const focusRing = editing
    ? "outline-hidden data-focused:outline-solid data-focused:outline-3 data-focused:outline-offset-2 data-focused:outline-amber-400 data-focused:shadow-[0_0_0_2px_rgb(0_0_0/0.6)]"
    : "outline-hidden focus-visible:outline-solid focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-amber-400 focus-visible:shadow-[0_0_0_2px_rgb(0_0_0/0.6)]";
  // Around the arrows of a box too, not just the part typed into.
  const boxRing = editing
    ? "has-data-focused:outline-solid has-data-focused:outline-3 has-data-focused:outline-offset-2 has-data-focused:outline-amber-400 has-data-focused:shadow-[0_0_0_2px_rgb(0_0_0/0.6)]"
    : "has-focus-visible:outline-solid has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-amber-400 has-focus-visible:shadow-[0_0_0_2px_rgb(0_0_0/0.6)]";
  const typingCursor = !editing && "cursor-text";
  const textOf = (prop: string, multiline = false) =>
    typing ? (
      <InlineText id={node.id} prop={prop} text={String(p[prop] ?? "")} multiline={multiline} />
    ) : (
      String(p[prop] ?? "")
    );
  const emptyLook = emptyText(text ? { ...p, reserve: false } : p, { editing, typing });
  const fieldProp = inlineProp(node.type, p) ?? "value";
  const fieldEdit = (multiline: boolean) =>
    fieldTyping(node.id, fieldProp, String(p[fieldProp] ?? ""), multiline, typing);
  const fieldLook =
    typing &&
    cn("cursor-text caret-current select-text", fieldProp === "placeholder" && "text-zinc-400");

  switch (node.type) {
    case "Subpages":
      return (
        <div
          {...common}
          className={cn(
            "*:flex-auto",
            hiddenStyle,
            outline,
            used && "cursor-auto select-text [caret-color:auto]",
          )}
        >
          {children}
        </div>
      );
    case "Container":
      return (
        <div {...common} className={cn("rounded-[6px]", hiddenStyle, outline)}>
          {children}
        </div>
      );
    case "Form":
      return (
        <form
          {...common}
          noValidate
          onSubmit={(e) => e.preventDefault()}
          className={cn("flex flex-col rounded-[6px]", hiddenStyle, outline)}
          style={{ ...common.style, gap: Number(p.gap) }}
        >
          {children}
        </form>
      );
    case "Field": {
      const required = allNodes(node).some((n) => n !== node && n.props.required);
      return (
        <label
          {...common}
          className={cn("flex flex-col gap-1 rounded-[6px]", hiddenStyle, outline)}
        >
          {(p.label || typing) && (
            <span className="text-sm font-medium">
              {textOf("label")}
              {required && (
                <span aria-hidden className="ml-0.5 text-red-600">
                  *
                </span>
              )}
            </span>
          )}
          {children}
          {fieldError ? (
            <span role="alert" className="text-sm text-red-600">
              {fieldError}
            </span>
          ) : p["validator.checking"] ? (
            <span role="status" className="text-sm text-zinc-500">
              Checking…
            </span>
          ) : (
            p.hint && <span className="text-sm text-zinc-500">{String(p.hint)}</span>
          )}
        </label>
      );
    }
    case "Grid":
      return (
        <div
          {...common}
          className={cn("grid rounded-[6px]", hiddenStyle, outline)}
          style={{
            ...common.style,
            gridTemplateColumns: `repeat(${Math.max(1, Math.round(Number(p.columns)))}, minmax(0, 1fr))`,
            gap: Number(p.gap),
          }}
        >
          {children}
        </div>
      );
    case "Panel":
      return (
        <div {...common} className={cn("flex flex-col gap-2", hiddenStyle, outline)}>
          {children}
        </div>
      );
    case "Dialog":
      if (editing)
        return (
          <div {...common} className={cn("flex flex-col", hiddenStyle, outline)}>
            {children}
          </div>
        );
      return (
        <GameDialog
          {...common}
          backdrop={String(p.backdrop)}
          dismissible={p.dismissible !== false}
          onDismiss={() => change("visible", false, "closed")}
        >
          {children}
        </GameDialog>
      );
    case "Center":
      return (
        <div
          {...common}
          className={cn(
            "flex min-h-16 flex-col items-center justify-center gap-2 rounded-[6px]",
            hiddenStyle,
            outline,
          )}
        >
          {children}
        </div>
      );
    case "Scroll":
      return (
        <div
          {...common}
          className={cn("flex flex-col gap-2 overflow-auto rounded-[6px]", hiddenStyle, outline)}
        >
          {children}
        </div>
      );
    case "Paragraph":
      return (
        <p
          {...common}
          dir="auto"
          className={cn(
            "rounded-[6px]",
            editing && !shown.length && "min-h-lh",
            hiddenStyle,
            outline,
          )}
        >
          {children}
        </p>
      );
    case "Label":
      if (inline)
        return (
          <span
            {...common}
            className={cn(
              "rounded-[6px] box-decoration-clone whitespace-pre-wrap",
              emptyLook,
              hiddenStyle,
              outline,
            )}
          >
            {textOf("text", true)}
          </span>
        );
      return (
        <p
          {...common}
          className={cn("rounded-[6px] whitespace-pre-wrap", emptyLook, hiddenStyle, outline)}
        >
          {textOf("text", true)}
        </p>
      );
    case "Heading": {
      const level = String(p.level);
      const Tag = level === "3" ? "h3" : level === "2" ? "h2" : "h1";
      return (
        <Tag
          {...common}
          className={cn(
            "rounded-[6px] font-semibold tracking-tight",
            emptyLook,
            level === "1" ? "text-2xl" : level === "2" ? "text-xl" : "text-lg",
            hiddenStyle,
            outline,
          )}
        >
          {textOf("text")}
        </Tag>
      );
    }
    case "Link": {
      const look = cn(
        "self-start rounded-[6px] text-blue-600 underline underline-offset-2",
        inline && "box-decoration-clone",
        emptyLook,
        // Selecting a sentence takes its link too.
        inline ? !editing && "cursor-interactive" : pressable,
        !editing && focusRing,
        hiddenStyle,
        outline,
      );
      if (editing)
        return (
          <a {...common} className={look}>
            {textOf("text")}
          </a>
        );
      return (
        <OutsideLink {...common} address={String(p.url)} className={look}>
          {textOf("text")}
        </OutsideLink>
      );
    }
    case "Image":
      return p.url ? (
        <AssetImg
          {...common}
          src={String(p.url)}
          alt={String(p.alt)}
          className={cn(
            "max-w-full self-start rounded-[8px]",
            inline && "inline-block align-middle",
            hiddenStyle,
            outline,
          )}
          style={{ ...common.style, objectFit: p.fit as React.CSSProperties["objectFit"] }}
        />
      ) : (
        <div
          {...common}
          role="img"
          aria-label={String(p.alt) || "No picture yet"}
          className={cn(
            "flex aspect-video items-center justify-center self-start rounded-[8px] border border-dashed border-zinc-300 text-xs text-zinc-400",
            inline && "inline-flex align-middle",
            hiddenStyle,
            outline,
          )}
        >
          No picture yet
        </div>
      );
    case "Separator":
      return <hr {...common} className={cn("my-1 border-zinc-200", hiddenStyle, outline)} />;
    case "ProgressBar": {
      const max = Number(p.max) || 1;
      return (
        <div
          {...common}
          role="progressbar"
          aria-valuenow={Number(p.value)}
          aria-valuemax={max}
          className={cn("h-2 overflow-hidden rounded-full bg-zinc-200", hiddenStyle, outline)}
        >
          <ProgressFill
            share={Math.max(0, Math.min(1, Number(p.value) / max))}
            color={p.fillColor ? String(p.fillColor) : undefined}
          />
        </div>
      );
    }
    case "Button":
    case "SubmitButton": {
      const look = cn(
        buttonLook(p, !editing && !p.disabled),
        pressable,
        focusRing,
        "data-active:outline-solid data-active:outline-2 data-active:outline-current/40",
        hiddenStyle,
        outline,
      );
      // Typed in place as a div: a button doesn't take a caret.
      if (typing)
        return (
          <div {...common} className={look}>
            {textOf("text")}
          </div>
        );
      return (
        <button
          {...common}
          {...focus}
          type={node.type === "SubmitButton" ? "submit" : "button"}
          onClick={(e) => {
            select(e);
            if (!editing) pressButton(node.name, group, node.id);
          }}
          // A disabled button takes no pointer events, so while editing it only looks disabled.
          disabled={!editing && Boolean(p.disabled)}
          aria-label={String(p.alt ?? "") || undefined}
          className={look}
        >
          {p.icon ? (
            <>
              {/* As tall as a line of text, so a button with only an icon matches the ones beside it. */}
              <span className="inline-flex h-lh min-w-lh items-center justify-center">
                <IconMark name={String(p.icon)} size={Number(p.iconSize) || "1.25em"} />
              </span>
              {p.text !== "" && <span>{String(p.text)}</span>}
            </>
          ) : (
            String(p.text)
          )}
        </button>
      );
    }
    case "CheckBox":
    case "Switch": {
      const prop = node.type === "CheckBox" ? "checked" : "on";
      return (
        <label
          {...common}
          className={cn(
            "flex items-center gap-2 self-start rounded-[6px]",
            pressable,
            hiddenStyle,
            outline,
          )}
        >
          <input
            {...focus}
            type="checkbox"
            role={node.type === "Switch" ? "switch" : undefined}
            checked={Boolean(p[prop])}
            disabled={Boolean(p.disabled)}
            onChange={(e) => change(prop, e.target.checked, "toggled")}
            className={cn(
              pressable,
              focusRing,
              node.type === "Switch"
                ? "relative h-5 w-9 flex-none appearance-none rounded-full bg-zinc-300 transition-colors before:absolute before:top-0.5 before:left-0.5 before:size-4 before:rounded-full before:bg-white before:shadow-sm before:transition-transform checked:bg-zinc-900 checked:before:translate-x-4 disabled:opacity-50"
                : "game-check",
            )}
          />
          {textOf("text")}
        </label>
      );
    }
    case "TextInput":
      return (
        <input
          key={typing ? "typing" : "shown"}
          {...common}
          {...focus}
          readOnly={editing}
          value={String(p.value)}
          placeholder={String(p.placeholder)}
          aria-required={Boolean(p.required) || undefined}
          aria-invalid={Boolean(p.error) || undefined}
          onChange={(e) => change("value", e.target.value)}
          onFocus={focus.onFocus}
          onBlur={() => {
            focus.onBlur?.();
            leave();
          }}
          onKeyDown={(e) => {
            if (e.key !== "Enter" || editing) return;
            // The engine submits the Form, so the browser's own submit doesn't run twice.
            e.preventDefault();
            pressEnter(node.name, group, node.id);
          }}
          {...fieldEdit(false)}
          className={cn(
            "rounded-[10px] border border-zinc-300 px-3 py-2 aria-invalid:border-red-500",
            typingCursor,
            focusRing,
            hiddenStyle,
            outline,
            fieldLook,
          )}
        />
      );
    case "TextArea":
      return (
        <textarea
          key={typing ? "typing" : "shown"}
          {...common}
          {...focus}
          readOnly={editing}
          value={String(p.value)}
          rows={Math.max(1, Number(p.rows))}
          placeholder={String(p.placeholder)}
          aria-required={Boolean(p.required) || undefined}
          aria-invalid={Boolean(p.error) || undefined}
          onChange={(e) => change("value", e.target.value)}
          onFocus={focus.onFocus}
          onBlur={() => {
            focus.onBlur?.();
            leave();
          }}
          {...fieldEdit(true)}
          className={cn(
            "resize-y rounded-[10px] border border-zinc-300 px-3 py-2 aria-invalid:border-red-500",
            typingCursor,
            focusRing,
            hiddenStyle,
            outline,
            fieldLook,
          )}
        />
      );
    case "Dropdown":
    case "Combobox":
      return (
        <PickerView
          node={node}
          p={p}
          shown={shown}
          view={view}
          editing={editing}
          selectedId={selectedId}
          box={common}
          focus={focus}
          className={cn(
            node.type === "Dropdown" ? cn(pressable, focusRing) : boxRing,
            hiddenStyle,
            outline,
          )}
          onPick={(value) => change("value", value)}
          onSearch={(text) => change("search", text, "searched")}
          onEnter={() => pressEnter(node.name, group, node.id)}
          onLeave={leave}
        />
      );
    case "Option":
      return (
        <OptionView
          p={p}
          box={common}
          editing={editing}
          onPicked={() => pressButton(node.name, group, node.id)}
          className={cn(pressable, hiddenStyle, outline)}
        >
          {typing ? textOf("text") : undefined}
        </OptionView>
      );
    case "Icon":
      return (
        <span
          {...common}
          role={p.alt ? "img" : undefined}
          aria-label={String(p.alt) || undefined}
          aria-hidden={!p.alt || undefined}
          className={cn("inline-flex flex-none", inline && "align-middle", hiddenStyle, outline)}
        >
          <IconMark name={String(p.icon)} size={Number(p.size)} />
        </span>
      );
    case "Slider": {
      const min = Number(p.min);
      const max = Number(p.max);
      const pct = max > min ? Math.max(0, Math.min(1, (Number(p.value) - min) / (max - min))) : 0;
      return (
        <SliderInput
          {...common}
          {...focus}
          thumbImage={String(p.thumbImage ?? "")}
          type="range"
          readOnly={editing}
          value={Number(p.value)}
          min={min}
          max={max}
          step={Number(p.step) || "any"}
          onChange={(e) => {
            if (!editing) change("value", Number(e.target.value));
          }}
          onBlur={() => {
            focus.onBlur?.();
            leave();
          }}
          aria-invalid={Boolean(p.error) || undefined}
          data-thumb-border={Number(p.thumbBorderWidth) > 0 || undefined}
          className={cn("game-slider rounded-full", pressable, focusRing, hiddenStyle, outline)}
          style={
            {
              ...common.style,
              "--pct": pct,
              "--thumb-w": px(p.thumbWidth),
              "--thumb-h": px(p.thumbHeight),
              "--track-h": px(p.trackHeight),
              ...(p.thumbRadius !== "" && { "--thumb-r": px(p.thumbRadius) }),
              ...(p.trackRadius !== "" && { "--track-r": px(p.trackRadius) }),
              ...(p.thumbBorderWidth && { "--thumb-border-w": px(p.thumbBorderWidth) }),
              ...(p.thumbBorderColor && { "--thumb-border-color": String(p.thumbBorderColor) }),
              ...(p.fillColor && { "--fill-color": String(p.fillColor) }),
              ...(p.trackColor && { "--track-color": String(p.trackColor) }),
              ...(p.thumbColor && { "--thumb-color": String(p.thumbColor) }),
            } as React.CSSProperties
          }
        />
      );
    }
    case "NumberInput": {
      const step = Number(p.step) || 1;
      const stepBy = (dir: 1 | -1) => {
        if (editing) return;
        const next = Number((Number(p.value) + dir * step).toFixed(10));
        change("value", Math.max(Number(p.min), Math.min(Number(p.max), next)));
      };
      const arrow = "flex h-1/2 items-center px-0.5 text-zinc-500 hover:text-zinc-900";
      return (
        <div
          {...common}
          className={cn(
            "flex w-32 items-center gap-1 rounded-lg border border-zinc-300 px-3 py-2 has-aria-invalid:border-red-500",
            boxRing,
            hiddenStyle,
            outline,
          )}
        >
          <input
            {...focus}
            type="number"
            readOnly={editing}
            value={Number(p.value)}
            min={Number(p.min)}
            max={Number(p.max)}
            step={Number(p.step) || "any"}
            onChange={(e) => {
              if (editing || e.target.value === "") return;
              change("value", Number(e.target.value));
            }}
            onBlur={() => {
              focus.onBlur?.();
              leave();
            }}
            aria-invalid={Boolean(p.error) || undefined}
            className={cn("game-number min-w-0 flex-1 bg-transparent outline-hidden", typingCursor)}
          />
          <span className="-my-1 flex flex-col self-stretch">
            <button
              type="button"
              tabIndex={-1}
              aria-label="Increase"
              className={cn(arrow, pressable)}
              onClick={() => stepBy(1)}
            >
              <svg viewBox="0 0 24 24" className="size-3.5" fill="currentColor" aria-hidden>
                <path d="M12 8l6 6H6z" />
              </svg>
            </button>
            <button
              type="button"
              tabIndex={-1}
              aria-label="Decrease"
              className={cn(arrow, pressable)}
              onClick={() => stepBy(-1)}
            >
              <svg viewBox="0 0 24 24" className="size-3.5" fill="currentColor" aria-hidden>
                <path d="M12 16l-6-6h12z" />
              </svg>
            </button>
          </span>
        </div>
      );
    }
    case "List":
      return (
        <ul
          {...common}
          className={cn("divide-y rounded-lg border border-zinc-200", hiddenStyle, outline)}
        >
          {items.length + shown.length === 0 && (
            <li className="px-3 py-2 text-zinc-400">No items yet</li>
          )}
          {items.map((item, i) => {
            const checked =
              p.checkable === true &&
              Array.isArray(p.checked) &&
              (p.checked as unknown[])[i] === true;
            const label = (
              <span className={cn(checked && "text-zinc-400 line-through")}>{item}</span>
            );
            const box = p.checkable === true && (
              <input
                type="checkbox"
                aria-label={`Done: ${item}`}
                checked={checked}
                readOnly={editing}
                tabIndex={editing ? -1 : undefined}
                onClick={(e) => e.stopPropagation()}
                onChange={(e) =>
                  !editing && toggleItem(node.name, i, e.target.checked, group, node.id)
                }
                className={cn("game-check flex-none", pressable, focusRing)}
              />
            );
            return editing ? (
              // oxlint-disable-next-line react/no-array-index-key -- rows can repeat the same text
              <li key={i} className="flex items-center gap-3 px-3 py-2">
                {box}
                {label}
              </li>
            ) : (
              // The row is a button, so Tab reaches it and Enter or Space presses it.
              // oxlint-disable-next-line react/no-array-index-key -- rows can repeat the same text
              <li key={i} className="flex items-center gap-3 px-3">
                {box}
                <button
                  type="button"
                  className={cn("flex-1 py-2 text-left", pressable, focusRing)}
                  onClick={() => emit("itemPressed", [i])}
                >
                  {label}
                </button>
              </li>
            );
          })}
          {shown.map((s, i) => (
            <li
              key={s.key}
              className={cn("px-3 py-2", pressable)}
              onClick={() => emit("itemPressed", [items.length + i])}
            >
              {view({ ...s, key: "row" })}
            </li>
          ))}
        </ul>
      );
    case "Canvas":
      return (
        <GameScreen
          node={node}
          props={p}
          shown={shown}
          selectedId={selectedId}
          className={cn(hiddenStyle, outline)}
          common={common}
          onPress={(x, y) => emit("pressed", [x, y])}
        />
      );
    case "Node":
      return drawn ? <>{children}</> : null;
    case "Timer":
      return null;
    default:
      return null;
  }
}

setSceneView(SceneView);
