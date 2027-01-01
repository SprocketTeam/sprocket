import { RiArrowRightSLine, RiForbidLine } from "@remixicon/react";
import { InputGroup, InputGroupAddon } from "@sprocket/ui/chrome/input-group";
import { EASES } from "@sprocket/lang";
import { transitions, type PropValue, type TransitionKind } from "../../../project/model.ts";
import { openTransition } from "../../shell/dock/dock.ts";
import { TRANSITION_ICONS } from "../transition/icons.ts";
import { Field } from "./Field.tsx";

type Read = (name: string) => PropValue | undefined;
type SetValues = (values: Record<string, PropValue>) => void;

/** The transition's kind, time and ease in one row; it opens in the Transitions tab, with a live preview. */
export function TransitionField({ read, set, doc }: { read: Read; set: SetValues; doc: string }) {
  const kind = String(read("transition") ?? "none") as TransitionKind;
  const Icon = TRANSITION_ICONS[kind] ?? RiForbidLine;
  const label = transitions().find((t) => t.value === kind)?.label ?? kind;
  const seconds = Number(read("transitionTime") ?? 0.5);
  const ease = String(read("transitionEase") ?? "auto");
  const easeLabel = ease === "auto" ? "" : (EASES.find((e) => e.value === ease)?.label ?? ease);
  return (
    <Field label="transition" doc={doc} value={kind} onReset={() => set({ transition: "none" })}>
      {(id) => (
        <InputGroup onClick={() => openTransition()}>
          <InputGroupAddon>
            <Icon />
          </InputGroupAddon>
          <button
            id={id}
            type="button"
            data-field-control=""
            className="flex h-full min-w-0 flex-1 cursor-pointer items-center gap-1 bg-transparent pl-1.5 text-left text-xs/relaxed outline-none"
          >
            <span className="min-w-0 flex-1 truncate">{label}</span>
            {kind !== "none" && (
              <span className="shrink-0 text-2xs text-muted-fg tabular-nums">
                {seconds} s{easeLabel && `, ${easeLabel}`}
              </span>
            )}
            <span className="mr-0.5  flex size-6 shrink-0 items-center justify-center text-muted-fg">
              <RiArrowRightSLine className="size-3.5" />
            </span>
          </button>
        </InputGroup>
      )}
    </Field>
  );
}
