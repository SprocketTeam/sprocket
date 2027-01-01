import { useRef, useState } from "react";
import { RiAddLine, RiArrowRightSLine, RiFileAddLine, RiFileCodeLine } from "@remixicon/react";
import { Button } from "@sprocket/ui/chrome/button";
import { DetailStrip } from "../../../ui/DetailStrip.tsx";
import { Pages } from "@sprocket/ui/chrome/pages";
import { BackLabel } from "../../../ui/BackLabel.tsx";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxTrigger,
  createComboboxController,
} from "@sprocket/ui/chrome/combobox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@sprocket/ui/chrome/dropdown-menu";
import {
  classChain,
  modifierSpec,
  modifiersFor,
  modifiersOf,
  isModifierName,
  baseScripts,
  canAttach,
  type NodeClassName,
  type SceneNode,
} from "../../../project/model.ts";
import { store, useStudio } from "../../../project/store.ts";
import { openScript } from "../../shell/dock/dock.ts";
import { NodeIcon } from "../../scene/NodeIcon.tsx";
import { ModifierIcon } from "../../scene/ModifierIcon.tsx";

export function AddToNode({ node }: { node: SceneNode }) {
  const bases = useStudio((s) => s.project.bases);
  const classes = classChain(node.type)
    .filter((c) => c !== "Node")
    .reverse();
  const hasScript = (c: NodeClassName) =>
    !!bases?.some((b) => b.type === c && baseScripts(b).length > 0);
  const [level, setLevel] = useState(0);
  return (
    <div className="flex gap-1 border-b px-3 py-2">
      <AddModifier node={node} />
      <DropdownMenu onOpenChange={(open) => open && setLevel(0)}>
        <DropdownMenuTrigger render={<Button variant="secondary" size="sm" />}>
          <RiFileAddLine /> Script
        </DropdownMenuTrigger>
        <DropdownMenuContent side="top" align="end" className="w-56">
          <Pages
            page={level}
            focus="[role=menuitem]"
            onBack={level ? () => setLevel(0) : undefined}
          >
            {level === 0 ? (
              <>
                <DropdownMenuItem onClick={() => addScriptTo(node)}>
                  <RiFileAddLine />
                  This {node.type}
                </DropdownMenuItem>
                <DropdownMenuItem closeOnSelect={false} onClick={() => setLevel(1)}>
                  <RiFileAddLine />
                  Extend Every…
                  <RiArrowRightSLine className="ml-auto text-muted-fg" />
                </DropdownMenuItem>
              </>
            ) : (
              <>
                <DropdownMenuItem closeOnSelect={false} onClick={() => setLevel(0)}>
                  <BackLabel />
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                {classes.map((c) => (
                  <DropdownMenuItem key={c} onClick={() => openScript(store.addBaseScript(c))}>
                    <NodeIcon type={c} className="size-3.5" />
                    {c}
                    {hasScript(c) && <span className="ml-auto text-2xs text-muted-fg">Open</span>}
                  </DropdownMenuItem>
                ))}
              </>
            )}
          </Pages>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

function addScriptTo(node: SceneNode) {
  const id = store.addScript(node.id);
  if (id) openScript(id);
}

const SCRIPT_ITEM = "Script";
const EXISTING = "Existing Scripts";
const BACK = "Back";
const SCRIPT_DOC =
  "A new script file named after this node, attached to it. Its event handlers run while the app plays.";
const EXISTING_DOC = "Attach a script file that's already in the project.";
const FILE_DOC =
  "Attach this script file. It runs on every node it's attached to, and each node keeps separate values for its public variables.";

const matches = ({ value: name }: { value: string }, query: string) =>
  name === BACK || name.toLowerCase().includes(query.trim().toLowerCase());

function AddModifier({ node }: { node: SceneNode }) {
  const project = useStudio((s) => s.project);
  const has = new Set(modifiersOf(node));
  // Script files it can take, by file name: names are unique, and no modifier ends in .ts.
  const attachable = new Map(
    (project.files ?? [])
      .filter((f) => canAttach(project, f, node.type) && !node.scripts?.includes(f.id))
      .map((f) => [`${f.name}.ts`, f]),
  );
  const [list] = useState(() => createComboboxController<string>());
  const [level, setLevel] = useState(0);
  const [query, setQuery] = useState("");
  const turned = useRef(false);
  const offered: string[] =
    level === 1 && attachable.size > 0
      ? [BACK, ...attachable.keys()]
      : [
          ...modifiersFor(node.type).filter((c) => !has.has(c)),
          SCRIPT_ITEM,
          ...(attachable.size > 0 ? [EXISTING] : []),
        ];
  const [highlighted, setHighlighted] = useState<string | null>(null);
  const docOf = (name: string | null) =>
    name === SCRIPT_ITEM
      ? SCRIPT_DOC
      : name === EXISTING
        ? EXISTING_DOC
        : name && attachable.has(name)
          ? FILE_DOC
          : !!name && isModifierName(name) && modifierSpec(name).doc;
  const drill = (to: number) => {
    setLevel(to);
    setQuery("");
  };
  return (
    <div className="flex-1">
      <Combobox<string>
        controller={list}
        items={offered}
        filter={matches}
        value={null}
        query={query}
        onQueryChange={setQuery}
        onOpenChange={(open, details) => {
          if (open) drill(0);
          // These two only turn the page.
          else if (details.reason === "item-press" && turned.current) details.cancel();
          turned.current = false;
        }}
        onValueChange={(name, details) => {
          const file = name ? attachable.get(name) : undefined;
          if (name === EXISTING || name === BACK) {
            turned.current = true;
            details.cancel();
            drill(name === EXISTING ? 1 : 0);
          } else if (name === SCRIPT_ITEM) addScriptTo(node);
          else if (file) store.attachScript(node.id, file.id);
          else if (name && isModifierName(name)) store.addModifier(node.id, name);
        }}
        onHighlight={(name) => setHighlighted(name)}
        autoHighlight
      >
        <ComboboxTrigger
          chevron={false}
          render={<Button variant="secondary" size="sm" className="w-full justify-center" />}
          aria-label="Attach Modifier"
        >
          <RiAddLine /> Modifier…
        </ComboboxTrigger>
        <ComboboxContent side="top" className="w-64">
          <ComboboxInput showTrigger={false} placeholder="Search…" className="text-xs" />
          <Pages
            page={level}
            onShown={(back) => list.highlight(back ? EXISTING : offered[0]!)}
            onBack={level ? () => drill(0) : undefined}
          >
            <ComboboxEmpty>No matches</ComboboxEmpty>
            <ComboboxList>
              {(name: string) => (
                <ComboboxItem key={name} value={name} className="items-center gap-2 text-xs">
                  {name === BACK ? (
                    <BackLabel />
                  ) : (
                    <>
                      {name === SCRIPT_ITEM || name === EXISTING || attachable.has(name) ? (
                        <RiFileCodeLine className="size-3.5 shrink-0 text-info" />
                      ) : (
                        isModifierName(name) && (
                          <ModifierIcon name={name} className="text-muted-fg" />
                        )
                      )}
                      {name}
                      {name === EXISTING && <RiArrowRightSLine className="ml-auto text-muted-fg" />}
                    </>
                  )}
                </ComboboxItem>
              )}
            </ComboboxList>
          </Pages>
          <DetailStrip>{docOf(highlighted)}</DetailStrip>
        </ComboboxContent>
      </Combobox>
    </div>
  );
}
