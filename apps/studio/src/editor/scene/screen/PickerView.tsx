import { allNodes, findNode, type PropValue, type SceneNode } from "../../../project/model.ts";
import type { Placed } from "../../../project/session.ts";
import { useStudio } from "../../../project/store.ts";
import { GamePicker } from "../GamePicker.tsx";
import { PickerPreview } from "../PickerPreview.tsx";

type Props = Record<string, PropValue | undefined>;

/** The Options in one of its children that typing filters; none for an action, which always shows. */
function choicesIn(at: Placed, live: Record<string, Props> | null | undefined): string[] {
  return allNodes(at.node).flatMap((n) => {
    if (n.type !== "Option") return [];
    const p = live?.[at.ids?.[n.id] ?? n.id] ?? n.props;
    return p.action || p.visible === false || p.enabled === false
      ? []
      : [String(p.text ?? "Option")];
  });
}

/** Whether one of its children waits until nothing matches: every Option in it does. */
function waits(at: Placed, live: Record<string, Props> | null | undefined): boolean {
  const options = allNodes(at.node).filter((n) => n.type === "Option");
  return (
    options.length > 0 &&
    options.every((n) => (live?.[at.ids?.[n.id] ?? n.id] ?? n.props).noMatches === true)
  );
}

/** A Dropdown or Combobox with the nodes inside it in its list. */
export function PickerView({
  node,
  p,
  shown,
  view,
  editing,
  selectedId,
  box,
  focus,
  className,
  onPick,
  onSearch,
  onEnter,
  onLeave,
}: {
  node: SceneNode;
  p: Props;
  shown: readonly Placed[];
  view: (at: Placed) => React.ReactNode;
  editing: boolean;
  selectedId?: string;
  box: React.HTMLAttributes<HTMLElement>;
  focus: React.ComponentProps<typeof GamePicker>["focus"];
  className: string;
  onPick: (value: string) => void;
  onSearch: (text: string) => void;
  onEnter: () => void;
  onLeave: () => void;
}) {
  // Scripts push to the options in place, so the same list can have more in it.
  "use no memo";
  const found = JSON.parse(
    useStudio((s) =>
      JSON.stringify(shown.map((at) => (waits(at, s.live) ? null : choicesIn(at, s.live)))),
    ),
  ) as (string[] | null)[];
  const empties = shown.filter((_, i) => found[i] === null);
  const others = shown.filter((_, i) => found[i] !== null);
  const choices = found.filter((texts) => texts !== null);
  // What comes after its last option stays in view under the ones that scroll.
  const rows = choices.findLastIndex((texts) => texts.length > 0) + 1;
  const several = (list: readonly Placed[]) => (list.length ? <>{list.map(view)}</> : null);
  const list = {
    box,
    options: Array.isArray(p.options) ? [...p.options] : [],
    value: String(p.value ?? ""),
    placeholder: String(p.placeholder ?? ""),
    rows: several(others.slice(0, rows)),
    footer: several(others.slice(rows)),
    empty: several(empties),
    className,
  };
  if (editing) {
    const open = node.children.length > 0 && !!selectedId && !!findNode(node, selectedId);
    return <PickerPreview {...list} open={open} />;
  }
  return (
    <GamePicker
      {...list}
      focus={focus}
      searches={node.type === "Combobox"}
      disabled={p.disabled === true}
      required={p.required === true}
      invalid={!!p.error}
      anyText={p.anyText === true}
      inside={choices.flat()}
      onPick={onPick}
      onSearch={onSearch}
      onEnter={onEnter}
      onLeave={onLeave}
    />
  );
}
