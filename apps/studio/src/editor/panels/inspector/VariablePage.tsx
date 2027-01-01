import type { Type, Value } from "@sprocket/lang";
import { BUILTIN_RECORDS } from "@sprocket/lang";
import type { NodeScript } from "../../../project/model.ts";
import { useStudio } from "../../../project/store.ts";
import { ArrayPage } from "./ArrayPage.tsx";
import { blankOf } from "./jsonValues.ts";

/** A list variable's page: each item is JSON text with an input per field. Edits write the running value, or the starting one. */
export function VariablePage({
  owner,
  script,
  name,
  items,
  write,
  onBack,
}: {
  owner: string;
  script: NodeScript;
  name: string;
  items: Value[];
  write: (name: string, value: Value) => void;
  onBack: () => void;
}) {
  const analysis = useStudio((s) => s.analyses[script.id]);
  const global = script.program.globals.find((g) => g.name === name);
  const type: Type | undefined =
    global?.type ?? analysis?.checked.types.get(global?.value.id ?? "");
  const records = [...BUILTIN_RECORDS, ...(script.program.records ?? [])];
  const element = type?.kind === "list" ? type.element : undefined;
  return (
    <ArrayPage
      owner={owner}
      type="Variable"
      prop={name}
      kind="json"
      items={items.map((item) => JSON.stringify(item))}
      set={(next) =>
        write(
          name,
          next.map((text) => JSON.parse(text) as Value),
        )
      }
      onBack={onBack}
      blank={JSON.stringify(blankOf(element, records))}
    />
  );
}
