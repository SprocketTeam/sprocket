import { extensions, type VariableKindContribution } from "@sprocket/lang";

export interface VariableKind extends VariableKindContribution {
  /** The extension that adds and keeps it. */
  extension: string;
  extensionName: string;
}

/** The kinds of variable extensions add, like Cloud variable, from those that are on and allowed. */
export const variableKinds = (): VariableKind[] =>
  extensions().flatMap((e) =>
    (e.contributes.variables ?? []).map((kind) => ({
      ...kind,
      extension: e.id,
      extensionName: e.name,
    })),
  );

export const variableKind = (id: string | undefined) =>
  id ? variableKinds().find((k) => k.id === id) : undefined;
