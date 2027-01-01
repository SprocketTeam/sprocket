import { createNode, type NodeType, type PropValue, type Scene, type SceneNode } from "./model.ts";

/** The prefab `ask` and `confirm` show. It's in a project's scenes only once someone changes it. */
export const QUESTION_SCENE = "built-in-question";
const NODE = "built-in-";

export const isBuiltInNodeId = (id: string) => id.startsWith(NODE);

const node = (
  type: NodeType,
  id: string,
  name: string,
  props: Record<string, PropValue>,
  children: SceneNode[] = [],
): SceneNode => {
  const made = createNode(type, name);
  return { ...made, id: `${NODE}${id}`, props: { ...made.props, ...props }, children };
};

const button = (id: string, text: string, variant: string) =>
  node("Button", id, text, {
    text,
    variant,
    minWidth: 80,
    fontSize: 14,
    lineHeight: 1.43,
    borderRadius: 6,
  });

const buttons = (id: string, name: string, children: SceneNode[]) =>
  node("Container", id, name, { direction: "row", justify: "end", gap: 8 }, children);

// The same look as `QuestionBody.tsx`, which shows until the project has its own copy.
const makeQuestion = (): Scene => ({
  id: QUESTION_SCENE,
  name: "Question",
  settings: {},
  root: node(
    "Dialog",
    "dialog",
    "Question",
    {
      visible: true,
      dismissible: false,
      backdrop: "#00000066",
      maxWidth: 384,
      gap: 16,
      paddingX: 20,
      paddingY: 20,
      background: "#ffffff",
      color: "#18181b",
      borderRadius: 10,
      shadow: "large",
    },
    [
      node("Label", "message", "Message", {
        text: "Question",
        fontSize: 16,
        fontWeight: "medium",
        lineHeight: 1.5,
      }),
      node("TextInput", "answer", "Answer", {
        background: "#ffffff",
        fontSize: 16,
        borderRadius: 6,
      }),
      buttons("ask-buttons", "AskButtons", [
        button("cancel", "Cancel", "secondary"),
        button("ok", "OK", "primary"),
      ]),
      buttons("confirm-buttons", "ConfirmButtons", [
        button("no", "No", "secondary"),
        button("yes", "Yes", "primary"),
      ]),
    ],
  ),
});

let question: Scene | undefined;

export const builtInScene = (id: string): Scene | undefined =>
  id === QUESTION_SCENE ? (question ??= makeQuestion()) : undefined;
