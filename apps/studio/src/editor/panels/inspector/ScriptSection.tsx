import { useState } from "react";
import type { Value } from "@sprocket/lang";
import {
  RiCloseLine,
  RiDeleteBinLine,
  RiEditLine,
  RiExternalLinkLine,
  RiFileCodeLine,
} from "@remixicon/react";
import { Button } from "@sprocket/ui/chrome/button";
import {
  attachedTo,
  findScene,
  publicFields as publicFieldsOf,
  recordsFor,
  scriptNameProblem,
  type NodeClassName,
  type NodeScript,
  type PropValue,
  type SceneNode,
} from "../../../project/model.ts";
import { store, useStudio } from "../../../project/store.ts";
import { openScript } from "../../shell/dock/dock.ts";
import { InlineRename } from "../../../ui/InlineRename.tsx";
import { Section } from "./Section.tsx";
import { scriptMatches } from "./filters.ts";
import { publicDataStart } from "../../../project/startValues.ts";
import { PublicDataField, PublicVariableField, VariableField } from "./ScriptVariables.tsx";

export function ScriptSection({
  node,
  script,
  base,
  from,
  sortDisabled,
  live,
  write,
  matches,
}: {
  node: SceneNode;
  script: NodeScript;
  base?: NodeClassName;
  /** The scene a placed scene's script is from; it's changed there. */
  from?: string;
  sortDisabled?: boolean;
  live: Record<string, Value> | undefined;
  write: (name: string, value: Value) => void;
  matches: (...text: string[]) => boolean;
}) {
  const [renaming, setRenaming] = useState(false);
  const analysis = useStudio((s) => s.analyses[script.id]);
  const nodes = useStudio((s) => (base ? 0 : attachedTo(s.project, script.id).length));
  const root = useStudio((s) =>
    node.instance ? findScene(s.project, node.instance)?.root : undefined,
  );
  const project = useStudio((s) => s.project);
  const rootFields = root?.fields?.[script.id];
  if (!scriptMatches(script, matches)) return null;
  const file = `${script.name}.ts`;
  // What the placed scene's root sets is where the copy's variables start.
  const publicFields = publicFieldsOf(script.program).map((field) => {
    const value = rootFields?.[field.name];
    return typeof value === typeof field.value ? { ...field, value: value as PropValue } : field;
  });
  const globals = matches(file)
    ? script.program.globals
    : script.program.globals.filter((g) => matches(g.name));
  return (
    <Section
      sortId={base || from ? undefined : script.id}
      sortDisabled={sortDisabled}
      title={`${file} (Script)`}
      icon={<RiFileCodeLine className="size-3.5 shrink-0 text-info" />}
      doc={
        from
          ? `From ${from}. Change it there; public variables set here apply only to this one.`
          : base
            ? `A script that runs on every ${base}. Its variables are listed here.`
            : "A script file attached to this node. It runs while the app plays, on every node it's attached to; each node keeps separate values for its public variables."
      }
      hint={
        from ? `from ${from}` : base ? `every ${base}` : nodes > 1 ? `on ${nodes} nodes` : undefined
      }
      onDoubleClick={() => !from && setRenaming(true)}
      editing={
        renaming && (
          <ScriptNameInput
            id={script.id}
            value={script.name}
            onDone={(name) => {
              if (name !== null) store.renameScript(script.id, name);
              setRenaming(false);
            }}
          />
        )
      }
      action={
        <>
          <Button
            variant="ghost"
            size="icon-xs"
            className="text-muted-fg"
            tooltip="Open"
            tooltipSide="top"
            onClick={() => openScript(script.id)}
          >
            <RiExternalLinkLine />
          </Button>
          {!from && (
            <>
              <Button
                variant="ghost"
                size="icon-xs"
                className="text-muted-fg"
                tooltip="Rename"
                tooltipSide="top"
                aria-label={`Rename ${file}`}
                onClick={() => setRenaming(true)}
              >
                <RiEditLine />
              </Button>
              {base ? (
                <Button
                  variant="ghost"
                  size="icon-xs"
                  className="text-muted-fg hover:text-destructive"
                  tooltip="Delete"
                  tooltipSide="top"
                  aria-label={`Delete ${file}`}
                  confirm={{
                    title: `Delete ${file}?`,
                    description: `It stops running on every ${base}. You can restore it from Timeline.`,
                    action: "Delete",
                  }}
                  onClick={() => store.deleteScript(script.id)}
                >
                  <RiDeleteBinLine />
                </Button>
              ) : (
                <Button
                  variant="ghost"
                  size="icon-xs"
                  className="text-muted-fg"
                  tooltip="Remove"
                  tooltipSide="top"
                  aria-label={`Remove ${file}`}
                  onClick={() => store.detachScript(node.id, script.id)}
                >
                  <RiCloseLine />
                </Button>
              )}
            </>
          )}
        </>
      }
    >
      {globals.length ? (
        globals.map((global) => {
          const field = publicFields.find((f) => f.name === global.name);
          const data = publicDataStart(script, global.name, recordsFor(project, script.program), [
            node,
            root,
          ]);
          if (data !== undefined)
            return (
              <PublicDataField
                key={global.id}
                node={node}
                scriptId={script.id}
                file={file}
                name={global.name}
                start={data}
                live={live}
                write={write}
              />
            );
          return field ? (
            <PublicVariableField
              key={global.id}
              node={node}
              scriptId={script.id}
              file={file}
              field={field}
              live={live}
              write={write}
            />
          ) : (
            <VariableField
              key={global.id}
              scriptId={script.id}
              file={file}
              global={global}
              type={global.type ?? analysis?.checked.types.get(global.value.id)}
              live={live}
              write={write}
            />
          );
        })
      ) : (
        <p className="text-xs text-muted-fg">No variables</p>
      )}
    </Section>
  );
}

function ScriptNameInput({
  id,
  value,
  onDone,
}: {
  id: string;
  value: string;
  onDone: (name: string | null) => void;
}) {
  return (
    <InlineRename
      value={value}
      aria-label="Script name"
      problem={(n) => scriptNameProblem(store.state.project, id, n)}
      onCommit={onDone}
      onCancel={() => onDone(null)}
      className="font-mono text-xs"
    />
  );
}
