import { useEffect, useRef, useState } from "react";
import { plural } from "@sprocket/lang";
import type { Value } from "@sprocket/lang";
import { RiCloseLine, RiLinkM, RiShapeLine } from "@remixicon/react";
import { Badge } from "@sprocket/ui/chrome/badge";
import { Button } from "@sprocket/ui/chrome/button";
import { cn } from "@sprocket/ui/lib/utils";
import {
  baseScriptsFor,
  builtInModifiers,
  classChain,
  modifierProps,
  modifierSpec,
  modifiersOf,
  findNode,
  nodeClass,
  nodeSpec,
  recordsFor,
  scriptsOf,
  specOf,
  type FieldValue,
  type ModifierName,
  type NodeClassName,
  type NodeScript,
  type PropSpec,
  type SceneNode,
  propShown,
} from "../../../project/model.ts";
import { defaultsOf } from "../../../project/style.ts";
import { projectSceneWord, projectPrefabWord, runsLive } from "../../../project/appProject.ts";
import { editState } from "../../../project/editState.ts";
import { copyOf, copyPrefab, spawnedNode } from "../../../project/spawned.ts";
import { editedScene, store, useStudio } from "../../../project/store.ts";
import { useOnStop } from "../../scene/playChanges.ts";
import { revealScene } from "../../shell/dock/dock.ts";
import { colliderEditing } from "../../scene/colliderLayer.ts";
import { currentSession } from "../../scene/runner.ts";
import { NodeIcon } from "../../scene/NodeIcon.tsx";
import { ModifierIcon } from "../../scene/ModifierIcon.tsx";
import { openScene } from "../../scene/prefabMode.ts";
import { Hint } from "../../../ui/Hint.tsx";
import { Field } from "./Field.tsx";
import { FilterInput } from "./FilterInput.tsx";
import { ArrayPage } from "./ArrayPage.tsx";
import { OpenArrayPage, parseVariablePage } from "./arrayPage.ts";
import { publicDataStart, writtenValue } from "../../../project/startValues.ts";
import { VariablePage } from "./VariablePage.tsx";
import { takesAssets } from "../../../project/assetDrop.ts";
import {
  asItems,
  isListKind,
  openPage,
  rememberedPage,
  rememberPage,
  type ArrayPageState,
} from "./arrayPage.ts";
import { DocsIconLink } from "../../../ui/DocsLink.tsx";
import { nodeDocsPage } from "./nodeDocs.ts";
import { Sortable } from "@sprocket/ui/chrome/sortable";
import { Section, Zone } from "./Section.tsx";
import { useLiveGlobals } from "./liveValues.ts";
import { usePropBinding } from "./propBinding.ts";
import { changedCount, scriptMatches } from "./filters.ts";
import { PropList } from "./PropList.tsx";
import { BaseScriptButton, ClassSection } from "./ClassSection.tsx";
import { ScriptSection } from "./ScriptSection.tsx";
import { AddToNode } from "./AddToNode.tsx";
import { NodeStyleSection } from "./StyleSection.tsx";
import { canStyle } from "../../../project/styles.ts";
import { NameInput } from "./NameInputs.tsx";

const NO_GLOBALS: ReturnType<typeof useLiveGlobals>["globals"] = {};

function EditShapeButton({ node }: { node: SceneNode }) {
  const on = colliderEditing.useValue() === node.id;
  return (
    <Button
      variant={on ? "secondary" : "ghost"}
      size="icon-xs"
      className={cn(!on && "text-muted-fg")}
      tooltip={on ? "Done Editing Shape" : "Edit Shape in Scene"}
      tooltipSide="top"
      aria-pressed={on}
      onClick={() => {
        store.select(node.id);
        colliderEditing.set(on ? null : node.id);
        if (!on) revealScene();
      }}
    >
      <RiShapeLine />
    </Button>
  );
}

export function NodeInspector() {
  const root = useStudio((s) => editedScene(s)?.root ?? null);
  const selectedId = useStudio((s) => s.selectedId);
  // A node in a scene that isn't playing is edited as designed, even while running.
  const inGame = useStudio((s) => !!editState(s).live?.[s.selectedId]);
  const onStop = useOnStop();
  const clones = useStudio((s) => editState(s).clones.filter((c) => c.of === selectedId).length);
  const bases = useStudio((s) => s.project.bases);
  const files = useStudio((s) => s.project.files);
  const [filter, setFilter] = useState("");
  const [page, setPage] = useState<ArrayPageState | null>(rememberedPage);
  useEffect(() => rememberPage(page), [page]);
  const backTo = useRef<string | null>(null);
  const spawned = useStudio((s) => spawnedNode(s, selectedId));
  const prefab = useStudio((s) => copyPrefab(s, selectedId));
  const project = useStudio((s) => s.project);
  const app = runsLive(project);
  const node = findNode(root, selectedId) ?? spawned;
  if (page && node && page.owner !== node.id) setPage(null);
  const scripts: { script: NodeScript; base?: NodeClassName }[] = node
    ? [
        ...baseScriptsFor({ bases }, node.type),
        ...scriptsOf({ files }, node).map((script) => ({ script })),
      ]
    : [];
  const source = useStudio((s) =>
    node?.instance ? s.project.scenes.find((x) => x.id === node.instance) : undefined,
  );
  const sceneLabel = useStudio((s) => projectSceneWord(s.project));
  const placedScripts = source?.root ? scriptsOf({ files }, source.root) : [];
  // A spawned copy lists its prefab's scripts as its own too.
  const ownScripts = node
    ? scriptsOf({ files }, node).filter((x) => !placedScripts.includes(x))
    : [];
  const { globals: running, refresh: refreshLive } = useLiveGlobals(
    selectedId,
    [...placedScripts, ...scripts.map((ref) => ref.script)].map((s) => s.id),
  );
  // An app always runs, so the Inspector keeps to what's saved (ADR 0027).
  const live = app && !spawned ? NO_GLOBALS : running;
  const writeLive = (scriptId: string) => (name: string, value: Value) => {
    currentSession()?.runtimeOn(scriptId, selectedId)?.writeGlobal(name, value);
    refreshLive();
  };
  // Going back from a list's page focuses its row once the props show again.
  useEffect(() => {
    if (!backTo.current) return;
    document.querySelector<HTMLElement>(`[data-array-row="${backTo.current}"]`)?.focus();
    backTo.current = null;
  });
  if (!node)
    return (
      <p className="p-3 text-xs text-muted-fg">
        {root
          ? "Select a node to see its properties."
          : "Nothing to inspect yet. Create a node first."}
      </p>
    );
  const spec = specOf(node);
  const listProps = [
    ...spec.props,
    ...modifiersOf(node).flatMap((name) => modifierProps(node.type, name)),
  ].filter((p) => isListKind(p.kind));
  const paged = listProps.find(
    (p) =>
      p.name ===
      openPage(
        page,
        node.id,
        listProps.map((l) => l.name),
      ),
  );
  const variable = page?.owner === node.id ? parseVariablePage(page.prop) : null;
  const variableScript = variable
    ? [...placedScripts, ...scripts.map((ref) => ref.script)].find(
        (s) => s.id === variable.scriptId,
      )
    : undefined;
  const variableLive = variable && live[variable.scriptId];
  const variableStart =
    variable && !variableLive
      ? variableScript?.program.globals.find((g) => g.name === variable.name)?.value
      : undefined;
  const publicItems =
    variable && variableScript
      ? publicDataStart(
          variableScript,
          variable.name,
          recordsFor(project, variableScript.program),
          [node, source?.root],
        )
      : undefined;
  const variableItems = variableStart
    ? (publicItems ?? writtenValue(variableStart))
    : variableLive?.[variable!.name];
  if (variable && variableScript && Array.isArray(variableItems))
    return (
      <VariablePage
        owner={node.name}
        script={variableScript}
        name={variable.name}
        items={variableItems}
        write={
          publicItems !== undefined
            ? (name, value) => {
                const next = value as FieldValue;
                if (!copyOf(node.id)) store.setPublicValue(node.id, variable.scriptId, name, next);
                if (variableLive) writeLive(variable.scriptId)(name, structuredClone(value));
              }
            : variableLive
              ? writeLive(variable.scriptId)
              : (name, value) => store.setVariableStart(variable.scriptId, name, value)
        }
        onBack={() => {
          backTo.current = page!.prop;
          setPage(null);
        }}
      />
    );
  if (paged)
    return (
      <NodeArrayPage
        node={node}
        prop={paged}
        onBack={() => {
          backTo.current = paged.name;
          setPage(null);
        }}
      />
    );
  const needle = filter.trim().toLowerCase();
  const matches = (...text: string[]) =>
    !needle || text.some((t) => t.toLowerCase().includes(needle));
  const values = { ...defaultsOf(node.type), ...node.props };
  const props = spec.props.filter(
    (prop) => matches(prop.name, prop.doc) && propShown(prop, values),
  );
  const chain = classChain(node.type);
  const ownerOf = (prop: PropSpec) =>
    chain.findLast((name) => nodeClass(name).props?.some((own) => own.name === prop.name));
  const own = new Set(nodeSpec(node.type).props.map((p) => p.name));
  const groups = chain
    .map((name) => ({
      name,
      props: props.filter((p) => own.has(p.name) && ownerOf(p) === name),
    }))
    // A class that only builds in modifiers, like Audio, shows as those modifiers.
    .filter(
      (g) => g.props.length > 0 || (g.name !== "Node" && !nodeClass(g.name).modifiers?.length),
    );
  const shownClasses = new Set(groups.map((g) => g.name));
  const scriptClassOf = (modifier: ModifierName) =>
    chain.findLast(
      (name) => !shownClasses.has(name) && nodeClass(name).modifiers?.includes(modifier),
    );
  const modifiers = modifiersOf(node)
    .map((name) => ({
      name,
      props: modifierProps(node.type, name).filter((p) => matches(p.name, p.doc, name)),
    }))
    .filter((c) => !needle || c.props.length > 0);
  const builtIn = builtInModifiers(node.type);
  const added = modifiers.filter((c) => !builtIn.includes(c.name));

  return (
    <OpenArrayPage value={(prop) => setPage({ owner: node.id, prop })}>
      <div className="flex size-full flex-col text-sm">
        <header className="shrink-0 space-y-1 border-b px-3 py-2">
          <div className="flex min-w-0 items-center gap-2">
            <NodeIcon type={node.type} />
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <Hint label={`${node.name} (${node.type})`}>
                <div className="truncate font-medium">
                  {node.name}
                  {node.name !== node.type && (
                    <span className="ml-2 text-xs text-muted-fg">{node.type}</span>
                  )}
                </div>
              </Hint>
              {inGame && <Badge variant="secondary">Active</Badge>}
              {clones > 0 && (
                <Badge variant="outline" className="tabular-nums">
                  {plural(clones, "clone")}
                </Badge>
              )}
            </div>
          </div>
          <div className="text-xs text-muted-fg/80">{spec.doc}</div>
          {spawned && (
            <div className="flex items-center gap-1 rounded-md bg-muted py-0.5 pr-0.5 pl-2 text-xs">
              <span className="min-w-0 flex-1 truncate">
                {prefab ? `Spawned copy of ${prefab.name}` : "Spawned copy"}
              </span>
              {prefab && (
                <Button size="xs" variant="ghost" onClick={() => openScene(prefab.id, true)}>
                  Open {projectPrefabWord(project, { capital: true })}
                </Button>
              )}
            </div>
          )}
          {node.instance && !spawned && (
            <div className="flex items-center gap-1 rounded-md bg-info/10 py-0.5 pr-0.5 pl-2 text-xs">
              <RiLinkM className="size-3.5 shrink-0 text-info" />
              <span className="min-w-0 flex-1 truncate">
                {source ? `Instance of ${source.name}` : `Instance of (missing ${sceneLabel}!)`}
              </span>
              {source && (
                <div className="flex gap-0">
                  <Button size="xs" variant="ghost" onClick={() => openScene(source.id, true)}>
                    Open
                  </Button>
                  <Button
                    size="xs"
                    variant="ghost"
                    disabledWhy={
                      node.overrides?.some((n) => n !== "x" && n !== "y")
                        ? undefined
                        : "No properties are overridden"
                    }
                    tooltip={`Reset overriden properties (except position)`}
                    onClick={() => store.resetOverrides(node.id)}
                  >
                    Reset
                  </Button>
                </div>
              )}
            </div>
          )}
        </header>
        <div className="shrink-0 border-b px-2 py-1.5">
          <FilterInput value={filter} onChange={setFilter} />
        </div>

        <div className="min-h-0 flex-1 overflow-auto">
          <div className="space-y-2 border-b px-3 py-2">
            {spawned && (
              <p className="text-xs text-muted-fg">
                Changes to a spawned copy last until the run ends.
              </p>
            )}
            {!spawned && matches("name") && (
              <Field label="name" doc="How scripts refer to this node.">
                {(id) => <NameInput key={node.id} id={id} node={node} />}
              </Field>
            )}
            {inGame && !spawned && onStop !== "keep" && (
              <p className="text-xs text-muted-fg">
                {onStop === "discard"
                  ? "Changes made while playing go back when it stops."
                  : "Sprocket will ask whether to keep or discard changes after you exit play mode."}
              </p>
            )}
          </div>

          {groups.map((group) =>
            needle && group.props.length === 0 ? null : (
              <ClassSection
                key={`${node.id}:${group.name}:${needle ? "filtered" : ""}`}
                node={node}
                type={group.name}
                props={group.props}
              />
            ),
          )}

          {canStyle(node.type) && !spawned && (
            <NodeStyleSection key={`${node.id}:style`} node={node} matches={matches} />
          )}

          {modifiers
            .filter((c) => builtIn.includes(c.name))
            .map(({ name, props: shown }) => {
              const scriptClass = scriptClassOf(name);
              return (
                <Section
                  key={`${node.id}:${name}:${needle ? "filtered" : ""}`}
                  title={name}
                  icon={<ModifierIcon name={name} />}
                  doc={modifierSpec(name).doc}
                  hint={changedCount(node, shown)}
                  onAssetDrop={
                    name === "Audio" && !spawned
                      ? (id, ids) => store.dropAsset(node.id, id, name, ids)
                      : undefined
                  }
                  action={
                    <>
                      {scriptClass && <BaseScriptButton type={scriptClass} />}
                      <DocsIconLink page={nodeDocsPage(name)} label={`${name} Docs`} />
                    </>
                  }
                >
                  <PropList node={node} props={shown} />
                </Section>
              );
            })}

          <Zone label="Modifiers" shown={added.length > 0}>
            <Sortable
              ids={added.map((c) => c.name)}
              label={(name) => name}
              disabled={!!needle || !!spawned}
              onMove={(from, to) =>
                store.moveModifier(node.id, from + builtIn.length, to + builtIn.length)
              }
            >
              {added.map(({ name, props: shown }) => (
                <Section
                  key={`${node.id}:${name}:${needle ? "filtered" : ""}`}
                  sortId={name}
                  sortDisabled={!!needle || !!spawned}
                  title={name}
                  icon={<ModifierIcon name={name} />}
                  doc={modifierSpec(name).doc}
                  hint={changedCount(node, shown)}
                  onAssetDrop={
                    name === "Audio" && !spawned
                      ? (id, ids) => store.dropAsset(node.id, id, name, ids)
                      : undefined
                  }
                  action={
                    <>
                      {!spawned && name === "Collider" && <EditShapeButton node={node} />}
                      <DocsIconLink page={nodeDocsPage(name)} label={`${name} Docs`} />
                      {!spawned && (
                        <Button
                          variant="ghost"
                          size="icon-xs"
                          className="text-muted-fg"
                          tooltip={`Remove ${name}`}
                          tooltipSide="top"
                          onClick={() => store.removeAttribute(node.id, name)}
                        >
                          <RiCloseLine />
                        </Button>
                      )}
                    </>
                  }
                >
                  <PropList node={node} props={shown} />
                </Section>
              ))}
            </Sortable>
          </Zone>

          <Zone
            label="Inherited Scripts"
            shown={[
              ...placedScripts,
              ...scripts.filter((ref) => ref.base).map((ref) => ref.script),
            ].some((x) => scriptMatches(x, matches))}
          >
            {placedScripts.map((script) => (
              <ScriptSection
                key={script.id}
                node={node}
                script={script}
                from={source?.name}
                live={live[script.id]}
                write={writeLive(script.id)}
                matches={matches}
              />
            ))}
            {scripts
              .filter((ref) => ref.base)
              .map((ref) => (
                <ScriptSection
                  key={ref.script.id}
                  node={node}
                  script={ref.script}
                  base={ref.base}
                  live={live[ref.script.id]}
                  write={writeLive(ref.script.id)}
                  matches={matches}
                />
              ))}
          </Zone>

          <Zone label="Scripts" shown={ownScripts.some((x) => scriptMatches(x, matches))}>
            <Sortable
              ids={ownScripts.map((s) => s.id)}
              label={(id) => ownScripts.find((s) => s.id === id)?.name}
              disabled={!!needle || !!spawned}
              onMove={(from, to) => store.moveScript(node.id, from, to)}
            >
              {ownScripts.map((script) => (
                <ScriptSection
                  key={script.id}
                  node={node}
                  script={script}
                  from={spawned && prefab?.name}
                  sortDisabled={!!needle || !!spawned}
                  live={live[script.id]}
                  write={writeLive(script.id)}
                  matches={matches}
                />
              ))}
            </Sortable>
          </Zone>

          {needle &&
            groups.every((g) => g.props.length === 0) &&
            modifiers.length === 0 &&
            !scripts.some((ref) => scriptMatches(ref.script, matches)) &&
            !matches("name") && <p className="p-3 text-xs text-muted-fg">No matches</p>}

          {!needle && !spawned && <AddToNode node={node} />}
        </div>
      </div>
    </OpenArrayPage>
  );
}

function NodeArrayPage({
  node,
  prop,
  onBack,
}: {
  node: SceneNode;
  prop: PropSpec;
  onBack: () => void;
}) {
  const { value, set } = usePropBinding(node, prop);
  return (
    <ArrayPage
      owner={node.name}
      type={node.type}
      prop={prop.name}
      kind={prop.kind}
      items={asItems(value)}
      set={set}
      onBack={onBack}
      onAssetDrop={dropInto(node, prop.name)}
    />
  );
}

// Frames and sounds take an asset dropped on their page as a new item.
function dropInto(node: SceneNode, prop: string) {
  const section = prop === "audio.sounds" ? "Audio" : prop === "frames" ? "Animation" : undefined;
  if (!section || copyOf(node.id) || !takesAssets(node, section)) return undefined;
  return (id: string, ids: string[]) => store.dropAsset(node.id, id, section, ids);
}
