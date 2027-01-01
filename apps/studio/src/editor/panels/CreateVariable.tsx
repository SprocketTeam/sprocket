import { RiArrowDownSLine } from "@remixicon/react";
import { Button } from "@sprocket/ui/chrome/button";
import { ContextMenuItem } from "@sprocket/ui/chrome/context-menu";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@sprocket/ui/chrome/dropdown-menu";
import type { NewVariable } from "../../project/refactor.ts";
import { store } from "../../project/store.ts";
import type { MissingVariable } from "../shell/problems.ts";
import { reveal } from "./scriptRefs.ts";

const KINDS: { kind: NewVariable; title: string }[] = [
  { kind: "local", title: "Create Local Variable" },
  { kind: "script", title: "Create Script Variable" },
  { kind: "saved", title: "Create Saved Variable" },
];

interface Props {
  scriptId: string;
  missing: MissingVariable;
}

const kindsFor = ({ local }: MissingVariable) => KINDS.filter((k) => local || k.kind !== "local");

function create({ scriptId, missing }: Props, kind: NewVariable) {
  const id = store.createMissingVariable(scriptId, missing.nodeId, missing.name, kind);
  if (id) reveal(scriptId, id);
}

/** The fixes for a variable that nothing makes, beside its problem. */
export function CreateVariableButton(props: Props) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button size="xs" variant="outline" className="mr-2 shrink-0" />}
      >
        Create Variable
        <RiArrowDownSLine data-icon="inline-end" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-auto">
        {kindsFor(props.missing).map(({ kind, title }) => (
          <DropdownMenuItem key={kind} onClick={() => create(props, kind)}>
            {title}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function CreateVariableItems(props: Props) {
  return kindsFor(props.missing).map(({ kind, title }) => (
    <ContextMenuItem key={kind} onClick={() => create(props, kind)}>
      {title}
    </ContextMenuItem>
  ));
}
