import { completionsAt, match, type Completion } from "../../blocks/completion.ts";
import { HOLE, programToState, type BlockState } from "../../blocks/serialize.ts";
import { allScripts, sceneInfo, type Project, type ScriptRef } from "../../project/model.ts";
import type { Analysis } from "../../project/store.ts";

export interface BlockHit {
  ref: ScriptRef;
  blockId: string;
  /** What matched: the block's label, an alias, or a value typed into it. */
  text: string;
}

export interface FindOptions {
  matchCase?: boolean;
  wholeWord?: boolean;
  regex?: boolean;
  scriptId?: string;
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function tester(query: string, { matchCase, wholeWord, regex }: FindOptions) {
  if (!regex && !wholeWord && !matchCase) {
    // Like the add-block menu, minus scattered letters, which match too much on a whole project.
    return (text: string) => {
      const quality = match(text, query);
      return quality !== null && quality < 3;
    };
  }
  const body = regex ? query : escape(query);
  let pattern: RegExp;
  try {
    pattern = new RegExp(wholeWord ? `\\b(?:${body})\\b` : body, matchCase ? "" : "i");
  } catch {
    return null;
  }
  return (text: string) => pattern.test(text);
}

function* walk(state: BlockState | undefined): Generator<BlockState> {
  if (!state) return;
  yield state;
  for (const input of Object.values(state.inputs ?? {})) {
    yield* walk(input.block);
    yield* walk(input.shadow);
  }
  yield* walk(state.next?.block);
}

const CALLS = new Set(["sp_call", "sp_call_statement"]);

const primitives = (extra: unknown) =>
  Object.entries(extra && typeof extra === "object" ? extra : {}).filter(
    ([, v]) => typeof v === "string" || typeof v === "number" || typeof v === "boolean",
  );

// The add-block entry a placed block came from: same type (a call either way round), the most
// fields and settings in common.
function entryFor(entries: Map<string, Completion[]>, state: BlockState) {
  const candidates = CALLS.has(state.type)
    ? [...CALLS].flatMap((type) => entries.get(type) ?? [])
    : (entries.get(state.type) ?? []);
  const extra = Object.fromEntries(primitives(state.extraState));
  let best: Completion | undefined;
  let bestScore = -Infinity;
  for (const entry of candidates) {
    const fields = Object.entries(entry.block?.fields ?? {});
    const settings = primitives(entry.block?.extraState);
    if (CALLS.has(state.type) && extra.name !== Object.fromEntries(settings).name) continue;
    const score =
      fields.filter(([k, v]) => state.fields?.[k] === v).length +
      settings.filter(([k, v]) => extra[k] === v).length -
      (fields.length + settings.length) / 100 +
      (entry.block?.type === state.type ? 0.5 : 0);
    if (score > bestScore) [best, bestScore] = [entry, score];
  }
  return best;
}

export function findBlocks(
  project: Project,
  analyses: Record<string, Analysis | undefined>,
  query: string,
  options: FindOptions = {},
): BlockHit[] | null {
  if (!query.trim()) return [];
  const test = tester(query.trim(), options);
  if (!test) return null;
  return allScripts(project).flatMap((ref) => {
    if (options.scriptId && ref.script.id !== options.scriptId) return [];
    const analysis = analyses[ref.script.id];
    if (!analysis) return [];
    const { program } = ref.script;
    const scene = sceneInfo(project, ref.scene, ref.base ? undefined : ref.node);
    const entries = new Map<string, Completion[]>();
    for (const entry of completionsAt(program, analysis.checked, { kind: "top" }, scene).items) {
      const type = entry.block?.type;
      if (type) entries.set(type, [...(entries.get(type) ?? []), entry]);
    }
    const hits: BlockHit[] = [];
    for (const top of programToState(program).blocks?.blocks ?? []) {
      for (const state of walk(top)) {
        if (!state.id || state.type === HOLE) continue;
        const entry = entryFor(entries, state);
        const texts = [
          ...Object.values(state.fields ?? {}).map(String),
          ...(entry ? [entry.label, ...(entry.keywords ?? [])] : []),
        ];
        const text = texts.find((t) => t && test(t));
        if (text) hits.push({ ref, blockId: state.id, text });
      }
    }
    return hits;
  });
}
