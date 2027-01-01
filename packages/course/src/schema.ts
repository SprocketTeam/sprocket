import type { Schema } from "@sprocket/lang";

const text = (maxLength: number, minLength = 1): Schema => ({
  type: "string",
  minLength,
  maxLength,
});
const value: Schema = { type: ["string", "number", "boolean"], maxLength: 2000 };
const expected: Schema = {
  anyOf: [value, { type: "array", items: text(2000, 0), maxItems: 200 }],
};
const step = (kind: string, properties: Record<string, Schema> = {}): Schema => ({
  type: "object",
  required: ["do", ...Object.keys(properties).filter((k) => k !== "message")],
  additionalProperties: false,
  properties: { do: { const: kind }, ...properties },
});
const node = text(80);
const count: Schema = { type: "integer", minimum: 0, maximum: 10_000 };
const message = text(500);

const project = (errorMessage: string): Schema => ({
  type: "object",
  maxSize: 300_000,
  errorMessage,
  required: ["scenes"],
  properties: {
    scenes: {
      type: "array",
      items: {
        type: "object",
        required: ["id", "name"],
        properties: { id: text(80), name: text(80) },
      },
    },
  },
});

/** What a lesson has to look like; publishing checks every lesson against it. */
export const LESSON_SCHEMA: Schema = {
  type: "object",
  required: ["id", "title", "starter", "steps", "checks"],
  additionalProperties: false,
  properties: {
    id: text(41),
    title: { ...text(80), errorMessage: "needs a title, up to 80 characters" },
    summary: text(200, 0),
    group: text(80, 0),
    course: text(40, 0),
    outcome: text(300, 0),
    starter: project("needs a starter project, as saved in a .sprocket file"),
    solution: project("needs a solution project, as saved in a .sprocket file"),
    steps: {
      type: "array",
      minItems: 1,
      maxItems: 30,
      errorMessage: "needs 1 to 30 steps, each with a title and a body, video or question",
      items: {
        type: "object",
        required: ["title"],
        additionalProperties: false,
        anyOf: [{ required: ["body"] }, { required: ["video"] }, { required: ["question"] }],
        properties: {
          title: text(80),
          body: text(4000),
          video: { ...text(500), errorMessage: "needs an https:// video link" },
          question: {
            type: "object",
            required: ["prompt", "choices", "answer"],
            additionalProperties: false,
            properties: {
              prompt: text(500),
              choices: { type: "array", minItems: 2, maxItems: 6, items: text(200) },
              answer: { type: "integer", minimum: 0, maximum: 5 },
              explain: text(1000, 0),
              predict: { type: "boolean" },
            },
          },
          checks: { type: "array", maxItems: 30, items: text(120) },
        },
      },
    },
    checks: {
      type: "array",
      maxItems: 30,
      items: {
        type: "object",
        required: ["name", "steps"],
        additionalProperties: false,
        properties: {
          name: text(120),
          description: text(500, 0),
          hint: text(1000, 0),
          hideSteps: { type: "boolean" },
          steps: {
            type: "array",
            minItems: 1,
            maxItems: 50,
            errorMessage: "needs 1 to 50 steps, and one of them has to expect something",
            contains: {
              type: "object",
              required: ["do"],
              properties: {
                do: {
                  enum: [
                    "expect",
                    "expectOutput",
                    "expectScene",
                    "expectClones",
                    "expectCommits",
                    "expectBranch",
                    "expectClean",
                    "expectMerged",
                  ],
                },
              },
            },
            items: {
              errorMessage: "is a step Academy can't read",
              oneOf: [
                step("wait", { seconds: { type: "number", minimum: 0, maximum: 60 } }),
                step("press", { node }),
                step("pressItem", { node, index: { type: "integer", minimum: 0, maximum: 9999 } }),
                step("leave", { node }),
                step("submitForm", { node }),
                step("type", { node, text: { type: "string", maxLength: 2000 } }),
                step("submit", { node, text: { type: "string", maxLength: 2000 } }),
                step("key", { key: text(40) }),
                step("restart"),
                {
                  ...step("expect", {
                    node,
                    prop: text(80),
                    toBe: expected,
                    notToBe: expected,
                    atLeast: { type: "number" },
                    atMost: { type: "number" },
                    message,
                  }),
                  required: ["do", "node", "prop"],
                  oneOf: [
                    { required: ["toBe"] },
                    { required: ["notToBe"] },
                    { anyOf: [{ required: ["atLeast"] }, { required: ["atMost"] }] },
                  ],
                },
                step("expectOutput", { toInclude: text(500), message }),
                step("expectScene", { name: text(80), message }),
                {
                  ...step("expectClones", {
                    node,
                    toBe: count,
                    atLeast: count,
                    atMost: count,
                    message,
                  }),
                  required: ["do", "node"],
                  oneOf: [
                    { required: ["toBe"] },
                    { anyOf: [{ required: ["atLeast"] }, { required: ["atMost"] }] },
                  ],
                },
                {
                  ...step("expectCommits", {
                    atLeast: { type: "integer", minimum: 0 },
                    message,
                  }),
                  required: ["do", "atLeast"],
                },
                {
                  ...step("expectBranch", {
                    name: text(100),
                    current: { type: "boolean" },
                    message,
                  }),
                  required: ["do", "name"],
                },
                step("expectClean", { message }),
                {
                  ...step("expectMerged", { branch: text(100), message }),
                  required: ["do", "branch"],
                },
              ],
            },
          },
        },
      },
    },
    blocks: { type: "array", maxItems: 200, items: text(120) },
    layout: {
      type: "object",
      additionalProperties: false,
      properties: {
        explorer: { type: "boolean" },
        inspector: { type: "boolean" },
        output: { type: "boolean" },
        typescript: { type: "boolean" },
        html: { type: "boolean" },
        pageEditing: { type: "boolean" },
        menubar: { type: "boolean" },
        sideViews: {
          type: "array",
          maxItems: 4,
          items: { type: "string", enum: ["explorer", "search", "scm", "extensions"] },
        },
      },
    },
    extensions: { type: "array", maxItems: 50, items: text(120) },
    workspace: {
      type: "object",
      additionalProperties: false,
      properties: {
        panels: { type: "array", maxItems: 40, items: text(80) },
        menus: { type: "array", maxItems: 12, items: text(20) },
        hideCommands: { type: "array", maxItems: 100, items: text(120) },
        // Values are read again, and checked, when the lesson opens.
        settings: { type: "object" },
        locked: { type: "boolean" },
      },
    },
  },
};
