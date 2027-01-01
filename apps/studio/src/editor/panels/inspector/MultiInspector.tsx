import { useState } from "react";
import { RiPaintBrushLine } from "@remixicon/react";
import { plural } from "@sprocket/lang";
import {
  STYLE_PROPS,
  modifierSpec,
  nodeClass,
  styledProps,
  type PropSpec,
  type SceneNode,
} from "../../../project/model.ts";
import { editState } from "../../../project/editState.ts";
import { useStudio } from "../../../project/store.ts";
import { ModifierIcon } from "../../scene/ModifierIcon.tsx";
import { NodeIcon } from "../../scene/NodeIcon.tsx";
import { FilterInput } from "./FilterInput.tsx";
import { dragging, sharedProps, targetFor } from "./multiEdit.ts";
import { PropList } from "./PropList.tsx";
import { PropTargetContext } from "./propBinding.ts";
import { Section } from "./Section.tsx";
import { AddProperty, StyleProps } from "./StyleSection.tsx";
import { shownSpecs } from "./styleSpecs.ts";

function typeCounts(nodes: SceneNode[]) {
  const counts = new Map<string, number>();
  for (const { type } of nodes) counts.set(type, (counts.get(type) ?? 0) + 1);
  return [...counts].map(([type, n]) => (n > 1 ? `${type} (${n})` : type)).join(", ");
}

/** Several nodes at once: the props they share. A field that differs says Mixed until it's set. */
export function MultiInspector({ nodes }: { nodes: SceneNode[] }) {
  const project = useStudio((s) => s.project);
  const live = useStudio((s) => editState(s).live);
  const [filter, setFilter] = useState("");
  const first = nodes[0]!;
  const shared = sharedProps(project, live, nodes);
  const target = targetFor(project, live, nodes, dragging.useValue());
  const needle = filter.trim().toLowerCase();
  const matching = (props: PropSpec[], ...names: string[]) =>
    props.filter(
      (p) => !needle || [p.name, p.doc, ...names].some((t) => t.toLowerCase().includes(needle)),
    );
  const classes = shared.classes
    .map((g) => ({ ...g, props: matching(g.props) }))
    .filter((g) => g.props.length > 0);
  const modifiers = shared.modifiers
    .map((g) => ({ ...g, props: matching(g.props, g.name) }))
    .filter((g) => g.props.length > 0);
  const common = new Set(shared.styles.map((p) => p.name));
  const styled = shownSpecs(first.type, (name) =>
    nodes.some((n) => name in n.props || name in styledProps(project, n)),
  ).filter((p) => common.has(p.name));
  const styles = styled.filter((p) => matching([p], STYLE_PROPS.get(p.name) ?? "").length > 0);
  const showStyles = needle ? styles.length > 0 : common.size > 0;
  const key = `${nodes.map((n) => n.id).join()}:${needle ? "filtered" : ""}`;
  return (
    <PropTargetContext value={target}>
      <div className="flex size-full flex-col text-sm">
        <header className="shrink-0 space-y-1 border-b px-3 py-2">
          <div className="flex min-w-0 items-center gap-2">
            <NodeIcon type={shared.type} />
            <div className="truncate font-medium">{plural(nodes.length, "node")} selected</div>
          </div>
          <div className="text-xs text-muted-fg/80">{typeCounts(nodes)}</div>
        </header>
        <div className="shrink-0 border-b px-2 py-1.5">
          <FilterInput value={filter} onChange={setFilter} />
        </div>
        <div className="min-h-0 flex-1 overflow-auto">
          {classes.map(({ name, props }) => (
            <Section
              key={`${key}:${name}`}
              title={name}
              icon={<NodeIcon type={name} className="size-3.5" />}
              doc={nodeClass(name).doc}
            >
              <PropList node={first} props={props} />
            </Section>
          ))}
          {showStyles && (
            <Section
              key={`${key}:style`}
              title="Style"
              icon={<RiPaintBrushLine className="size-3.5 shrink-0" />}
            >
              <StyleProps node={first} props={styles} />
              {!needle && (
                <AddProperty
                  type={first.type}
                  shown={styled}
                  allowed={common}
                  onAdd={(names) =>
                    target.set(
                      Object.fromEntries(
                        names.map((n) => [
                          n,
                          shared.styles.find((p) => p.name === n)?.default ?? "",
                        ]),
                      ),
                    )
                  }
                />
              )}
            </Section>
          )}
          {modifiers.map(({ name, props }) => (
            <Section
              key={`${key}:${name}`}
              title={name}
              icon={<ModifierIcon name={name} />}
              doc={modifierSpec(name).doc}
            >
              <PropList node={first} props={props} />
            </Section>
          ))}
          {needle && !classes.length && !modifiers.length && !showStyles && (
            <p className="p-3 text-xs text-muted-fg">No matches</p>
          )}
        </div>
      </div>
    </PropTargetContext>
  );
}
