import type { PropSpec, SceneNode } from "../../../project/model.ts";
import { PropField } from "./PropField.tsx";

/** A class's or modifier's props: ungrouped ones first, then each section in declared order. */
export function PropList({ node, props }: { node: SceneNode; props: PropSpec[] }) {
  const loose = props.filter((p) => !p.section);
  const sections = [...new Set(props.flatMap((p) => (p.section ? [p.section] : [])))];
  return (
    <>
      {loose.map((prop) => (
        <PropField key={prop.name} node={node} prop={prop} />
      ))}
      {sections.map((section) => (
        <div key={section} className="space-y-2 pt-2">
          <div className="text-2xs font-medium uppercase text-muted-fg/50">{section}</div>
          {props
            .filter((p) => p.section === section)
            .map((prop) => (
              <PropField key={prop.name} node={node} prop={prop} />
            ))}
        </div>
      ))}
    </>
  );
}
