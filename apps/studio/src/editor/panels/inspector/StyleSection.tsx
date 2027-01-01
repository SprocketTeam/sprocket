import { docsPageUrl } from "@sprocket/course";
import { useState } from "react";
import {
  RiAddLine,
  RiCloseLine,
  RiPaintBrushLine,
  RiQuestionLine,
  RiUploadLine,
} from "@remixicon/react";
import { Button } from "@sprocket/ui/chrome/button";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxTrigger,
} from "@sprocket/ui/chrome/combobox";
import { cn } from "@sprocket/ui/lib/utils";
import {
  STYLE_GROUPS,
  STYLE_PROPS,
  VECTOR_PROPS,
  isStyleProp,
  styleFilesOf,
  styleGroupsFor,
  styleSetting,
  stylesOn,
  type NodeClassName,
  type PropSpec,
  type PropValue,
  type SceneNode,
  type StyleGroup,
  type StyleGroupName,
} from "../../../project/model.ts";
import { store, useStudio } from "../../../project/store.ts";
import { useAltHeld } from "../../../ui/altHeld.ts";
import { DetailStrip } from "../../../ui/DetailStrip.tsx";
import { Hint } from "../../../ui/Hint.tsx";
import { StyleGroupIcon } from "../../scene/ModifierIcon.tsx";
import { PropList } from "./PropList.tsx";
import { RowActionContext } from "./propBinding.ts";
import { Section } from "./Section.tsx";
import { PAIR_NAMES, PAIRS, shownSpecs, styleSpecs } from "./styleSpecs.ts";

const ROW_BUTTON =
  "flex size-6 shrink-0 items-center justify-center rounded-sm text-muted-fg hover:bg-accent hover:text-fg [&_svg]:size-3.5";

/** Style props shown under their group's name, as the Inspector's own sections. */
export function StyleProps({ node, props }: { node: SceneNode; props: PropSpec[] }) {
  return (
    <>
      {styleGroupsFor(node.type).map((group) => {
        const own = props.filter((p) => STYLE_PROPS.get(p.name) === group);
        if (!own.length) return null;
        return (
          <div key={group} className="space-y-2 pt-1">
            <div className="group/style flex h-4 items-center gap-1.5 text-2xs font-medium text-muted-fg">
              <Hint label={(STYLE_GROUPS[group] as StyleGroup).doc} side="top">
                <span className="flex items-center gap-1.5">
                  <StyleGroupIcon name={group} className="size-3" />
                  {group}
                </span>
              </Hint>
              <span className="h-px flex-1 bg-border/60" />
              <Hint label={`${group} docs`} side="top">
                <a
                  href={`${docsPageUrl("apps/styles")}#${group.toLowerCase()}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`${group} docs`}
                  className="hidden size-4 items-center justify-center rounded-sm group-hover/style:flex hover:text-fg"
                >
                  <RiQuestionLine className="size-3" />
                </a>
              </Hint>
            </div>
            <PropList node={node} props={own.map((p) => ({ ...p, section: undefined }))} />
          </div>
        );
      })}
    </>
  );
}

/** Searchable list of the style props not shown yet, to add one. */
export function AddProperty({
  type,
  shown,
  allowed,
  onAdd,
}: {
  type: NodeClassName;
  shown: PropSpec[];
  /** Only these, when it isn't every style prop of the type. */
  allowed?: ReadonlySet<string>;
  onAdd: (names: string[]) => void;
}) {
  const taken = new Set(shown.map((p) => p.name));
  const specs = styleSpecs(type).filter(
    (p) => !taken.has(p.name) && (!allowed || allowed.has(p.name)),
  );
  const byLabel = new Map<string, { names: string[]; group: StyleGroupName; doc: string }>();
  for (const p of specs) {
    const pair = PAIRS.get(p.name);
    if (pair && !PAIR_NAMES.has(p.name)) continue;
    const label = PAIR_NAMES.get(p.name) ?? p.name;
    const doc = pair ? (VECTOR_PROPS[label]?.doc ?? p.doc) : p.doc;
    byLabel.set(label, {
      names: pair ? [p.name, pair] : [p.name],
      group: STYLE_PROPS.get(p.name)!,
      doc,
    });
  }
  const [highlighted, setHighlighted] = useState<string | null>(null);
  const keywords = (label: string) => {
    const item = byLabel.get(label)!;
    const group: StyleGroup = STYLE_GROUPS[item.group];
    return [label, item.group, ...(group.keywords ?? [])].join(" ").toLowerCase();
  };
  return (
    <Combobox<string>
      items={[...byLabel.keys()]}
      filter={({ value: label }, query) => keywords(label).includes(query.trim().toLowerCase())}
      value={null}
      onValueChange={(label) => {
        const item = label ? byLabel.get(label) : undefined;
        if (item) onAdd(item.names);
      }}
      onHighlight={(label) => setHighlighted(label)}
      autoHighlight
    >
      <ComboboxTrigger
        chevron={false}
        render={
          <Button
            variant="outline"
            size="default"
            className="w-full justify-center"
            disabledWhy={byLabel.size ? undefined : "It has every property"}
          />
        }
      >
        <RiAddLine /> Property…
      </ComboboxTrigger>
      <ComboboxContent className="w-64">
        <ComboboxInput showTrigger={false} placeholder="Search…" className="text-xs" />
        <ComboboxEmpty>No matches</ComboboxEmpty>
        <ComboboxList>
          {(label: string) => (
            <ComboboxItem key={label} value={label} className="items-center gap-2 text-xs">
              <StyleGroupIcon name={byLabel.get(label)!.group} className="text-muted-fg" />
              <span className="font-mono">{label}</span>
              <span className="ml-auto text-2xs text-muted-fg">{byLabel.get(label)!.group}</span>
            </ComboboxItem>
          )}
        </ComboboxList>
        <DetailStrip>{highlighted ? byLabel.get(highlighted)?.doc : undefined}</DetailStrip>
      </ComboboxContent>
    </Combobox>
  );
}

const NEW_STYLE = "New Style";
const NAMED_STYLE = "\0named";

/** Attach a style, or make one from the node's own style props. */
function AddStyle({ node }: { node: SceneNode }) {
  const styles = useStudio((s) => s.project.styles);
  const [query, setQuery] = useState("");
  const free = styleFilesOf({ styles }).filter((s) => !node.styles?.includes(s.id));
  const names = new Map(free.map((s) => [s.name, s.id]));
  const typed = query.trim();
  const found = (name: string) => name.toLowerCase().includes(typed.toLowerCase());
  const offerNew =
    !!typed &&
    ![NEW_STYLE, ...names.keys()].some(found) &&
    !styleFilesOf({ styles }).some((s) => s.name.toLowerCase() === typed.toLowerCase());
  return (
    <Combobox<string>
      items={offerNew ? [NAMED_STYLE] : [NEW_STYLE, ...names.keys()]}
      filter={({ value: name }) => name === NAMED_STYLE || found(name)}
      value={null}
      query={query}
      onQueryChange={setQuery}
      onOpenChange={(open) => open && setQuery("")}
      onValueChange={(name) => {
        if (name === NEW_STYLE) store.inspectStyle(store.addStyle({ fromNode: node.id }));
        else if (name === NAMED_STYLE)
          store.inspectStyle(store.addStyle({ fromNode: node.id, name: typed }));
        else if (name && names.has(name)) store.attachStyle(node.id, names.get(name)!);
      }}
      autoHighlight
    >
      <ComboboxTrigger
        chevron={false}
        render={
          <Button
            variant="ghost"
            size="icon-xs"
            className="text-muted-fg"
            tooltip="Add Style"
            tooltipSide="top"
          />
        }
      >
        <RiAddLine />
      </ComboboxTrigger>
      <ComboboxContent className="w-56">
        <ComboboxInput showTrigger={false} placeholder="Search…" className="text-xs" />
        <ComboboxEmpty>No matches</ComboboxEmpty>
        <ComboboxList>
          {(name: string) => (
            <ComboboxItem key={name} value={name} className="items-center gap-2 text-xs">
              {name === NEW_STYLE || name === NAMED_STYLE ? (
                <RiAddLine className="size-3.5 text-muted-fg" />
              ) : (
                <RiPaintBrushLine className="size-3.5 text-muted-fg" />
              )}
              {name === NAMED_STYLE ? `New Style “${typed}”` : name}
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}

export function StyleChip({
  name,
  hint,
  onOpen,
  onRemove,
}: {
  name: string;
  hint: string;
  onOpen: () => void;
  onRemove?: () => void;
}) {
  return (
    <span className="inline-flex h-6 max-w-full items-center rounded-md bg-muted text-xs">
      <Hint label={hint} side="top">
        <button
          type="button"
          onClick={onOpen}
          className={cn(
            "flex h-full min-w-0 items-center gap-1 rounded-md px-1.5 hover:bg-accent",
            onRemove && "rounded-r-none pr-1",
          )}
        >
          <RiPaintBrushLine className="size-3 shrink-0 text-muted-fg" />
          <span className="truncate">{name}</span>
        </button>
      </Hint>
      {onRemove && (
        <Hint label={`Remove ${name}`} side="top">
          <button
            type="button"
            aria-label={`Remove ${name}`}
            onClick={onRemove}
            className="flex h-full items-center rounded-r-md px-1 text-muted-fg hover:bg-accent hover:text-fg"
          >
            <RiCloseLine className="size-3" />
          </button>
        </Hint>
      )}
    </span>
  );
}

/** A node's look: the styles on it, then the style props it has, from them or set on it. */
export function NodeStyleSection({
  node,
  matches,
}: {
  node: SceneNode;
  matches: (...text: string[]) => boolean;
}) {
  const styles = useStudio((s) => s.project.styles);
  const alt = useAltHeld();
  const on = stylesOn({ styles }, node);
  const has = (name: string) =>
    name in node.props || on.some((s) => name in s.props && isStyleProp(node.type, name));
  const props = shownSpecs(node.type, has).filter((p) =>
    matches(p.name, p.doc, STYLE_PROPS.get(p.name) ?? ""),
  );
  const filtered = !matches("style");
  if (filtered && !props.length) return null;
  const own = Object.keys(node.props).filter((n) => isStyleProp(node.type, n)).length;
  const action = (names: string[]) => {
    const label = PAIR_NAMES.get(names[0]!) ?? names[0]!;
    const from = names.map((n) => styleSetting({ styles }, node, n)).find((s) => s !== undefined);
    const set = names.filter((n) => n in node.props);
    const target = from ?? on.at(-1);
    if (set.length && alt && target)
      return (
        <Hint label={`Update ${target.name} to match`} side="top">
          <button
            type="button"
            tabIndex={-1}
            aria-label={`Update ${target.name} to match`}
            className={ROW_BUTTON}
            onClick={() =>
              store.together(() =>
                set.forEach((n) => {
                  store.setStyleProp(target.id, n, node.props[n]);
                  store.unsetProp(node.id, n);
                }),
              )
            }
          >
            <RiUploadLine />
          </button>
        </Hint>
      );
    if (set.length)
      return (
        <Hint label={`Reset ${label}`} side="top">
          <button
            type="button"
            tabIndex={-1}
            aria-label={`Reset ${label}`}
            className={ROW_BUTTON}
            onClick={() => store.together(() => names.forEach((n) => store.unsetProp(node.id, n)))}
          >
            <RiCloseLine />
          </button>
        </Hint>
      );
    return (
      from && (
        <Hint label={`From ${from.name}`} side="top">
          <button
            type="button"
            tabIndex={-1}
            aria-label={`Open ${from.name}`}
            className={ROW_BUTTON}
            onClick={() => store.inspectStyle(from.id)}
          >
            <RiPaintBrushLine />
          </button>
        </Hint>
      )
    );
  };
  return (
    <Section
      key={`${node.id}:style`}
      title="Style"
      icon={<RiPaintBrushLine className="size-3.5 shrink-0" />}
      doc="How it looks and sits: the styles on it, then what's set on it alone, which wins."
      hint={own ? `${own} set` : undefined}
      action={<AddStyle node={node} />}
    >
      {on.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {on.map((style) => {
            const attached = node.styles?.includes(style.id);
            return (
              <StyleChip
                key={style.id}
                name={style.name}
                hint={attached ? `Open ${style.name}` : `On every ${style.types?.join(", ")}`}
                onOpen={() => store.inspectStyle(style.id)}
                onRemove={attached ? () => store.detachStyle(node.id, style.id) : undefined}
              />
            );
          })}
        </div>
      )}
      <RowActionContext value={action}>
        <StyleProps node={node} props={props} />
      </RowActionContext>
      {!filtered && (
        <AddProperty
          type={node.type}
          shown={props}
          onAdd={(names) => {
            const values: Record<string, PropValue> = {};
            const styled = Object.fromEntries(on.flatMap((s) => Object.entries(s.props)));
            const defaults = Object.fromEntries(
              styleSpecs(node.type).map((p) => [p.name, p.default]),
            );
            for (const n of names) values[n] = node.props[n] ?? styled[n] ?? defaults[n] ?? "";
            store.setProps(node.id, values);
          }}
        />
      )}
    </Section>
  );
}
