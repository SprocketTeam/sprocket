import {
  pickedCompletion,
  type Completion,
  type CompletionContext,
  type CompletionResult,
} from "@codemirror/autocomplete";
import { RangeSetBuilder, type Extension } from "@codemirror/state";
import {
  Decoration,
  EditorView,
  hoverTooltip,
  ViewPlugin,
  WidgetType,
  type DecorationSet,
  type ViewUpdate,
} from "@codemirror/view";
import {
  assetOf,
  check,
  knownValues,
  parseTypeScript,
  setOfType,
  optionSet,
  type AssetInfo,
  type Program,
  type SceneInfo,
  type ValueSet,
} from "@sprocket/lang";
import { acquireAssetUrl, assetIdOf, releaseAssetUrl } from "../../project/assets.ts";
import { store } from "../../project/store.ts";

export interface StringValues {
  scene: SceneInfo;
  /** The known set the text whose opening quote is at `quote` takes its value from. */
  setAt: (text: string, quote: number) => ValueSet | undefined;
}

export interface TextLiteral {
  /** Inside the quotes. */
  from: number;
  to: number;
  value: string;
}

/** The quoted text `pos` is in, on its line. */
export function literalAt(text: string, pos: number): TextLiteral | undefined {
  const start = text.lastIndexOf("\n", pos - 1) + 1;
  const newline = text.indexOf("\n", pos);
  const end = newline < 0 ? text.length : newline;
  let quote = "";
  let from = 0;
  for (let i = start; i < end; i++) {
    const c = text[i]!;
    if (!quote) {
      if (c === "/" && text[i + 1] === "/") return undefined;
      if (c !== '"' && c !== "'") continue;
      if (i >= pos) return undefined;
      quote = c;
      from = i + 1;
    } else if (c === "\\") i++;
    else if (c === quote) {
      if (i >= pos) return { from, to: i, value: text.slice(from, i) };
      quote = "";
    }
  }
  return quote && from <= pos ? { from, to: end, value: text.slice(from, end) } : undefined;
}

const KEY_CALL = /(?:^|[^\w$])(?:onKey|onKeyUp|isKeyDown)\(\s*$/;
const SCENE_CALL = /(?:^|[^\w$])(?:loadScene|changeScene|openPage)\(\s*$/;
const SOUND_CALL = /\.audio\.(?:play|playUntilDone|stop)\(\s*$/;
const PROP = /(?:^|[^\w$.])([A-Za-z_$][\w$]*)\.([\w$.]+)\s*(?:=|===|!==)\s*$/;
const FIELD = /(?:^|[{,]|\s)([A-Za-z_$][\w$]*)\s*:\s*$/;

/** Reads what a text takes from the words before it, for text the parser can't read yet. */
function guess(before: string, program: Program, scene: SceneInfo): ValueSet | undefined {
  if (KEY_CALL.test(before)) return { kind: "key" };
  if (SCENE_CALL.test(before)) return { kind: "scene" };
  if (SOUND_CALL.test(before)) return { kind: "sound", own: true };
  const prop = PROP.exec(before);
  if (prop) {
    const [, name, path] = prop as unknown as [string, string, string];
    const node = scene.nodes[name === "this" || name === "self" ? (scene.self ?? "") : name];
    const choices = node?.choices?.[path];
    return choices ? optionSet(path, choices) : setOfType(node?.props[path]);
  }
  const field = FIELD.exec(before)?.[1];
  const records = [...program.records, ...(scene.records ?? [])];
  return records.flatMap((r) => {
    const set = setOfType(r.fields.find((f) => f.name === field)?.type);
    return set ? [set] : [];
  })[0];
}

export function stringValues(scene: SceneInfo, program: Program, className: string): StringValues {
  let read: { text: string; sets: Map<number, ValueSet> } | undefined;
  const setsIn = (text: string) => {
    if (read?.text === text) return read.sets;
    const sets = new Map<number, ValueSet>();
    const parsed = parseTypeScript(text, { scene, className });
    if (!parsed.problem) {
      const { values } = check(parsed.program, scene);
      for (const [id, set] of values) {
        const span = parsed.spans.get(id);
        if (span) sets.set(span.from, set);
      }
    }
    read = { text, sets };
    return sets;
  };
  return {
    scene,
    setAt: (text, quote) =>
      setsIn(text).get(quote) ??
      guess(text.slice(text.lastIndexOf("\n", quote - 1) + 1, quote), program, scene),
  };
}

export interface ValueCompletion extends Completion {
  /** An `asset:` reference to draw before the name. */
  image?: string;
}

/** The project's values that fit the quoted text the caret is in, by the names people know. */
export function valueCompletions(
  context: CompletionContext,
  values: StringValues | undefined,
): CompletionResult | null {
  if (!values) return null;
  const text = context.state.doc.toString();
  const literal = literalAt(text, context.pos);
  if (!literal) return null;
  const set = values.setAt(text, literal.from - 1);
  if (!set) return null;
  const known = knownValues(set, values.scene);
  if (!known.length) return null;
  const options = known.map(({ value, label }): ValueCompletion => {
    const shown = set.kind === "key" ? value : label;
    const image = set.kind === "image" && value ? value : undefined;
    return {
      label: shown,
      type: "value",
      ...(shown !== label && { detail: label }),
      ...(image && { image, info: () => previewDOM(assetOf(image, values.scene)!) }),
      apply: (view, completion, from) => {
        const now = literalAt(view.state.doc.toString(), from);
        view.dispatch({
          changes: { from, to: now?.to ?? from, insert: value },
          selection: { anchor: from + value.length },
          userEvent: "input.complete",
          annotations: pickedCompletion.of(completion),
        });
      },
    };
  });
  // Text that's already a value would filter the list down to itself, so it lists them all.
  if (known.some((v) => v.value === literal.value && v.value))
    return { from: literal.from, options, filter: false };
  return { from: literal.from, options, validFor: /^[^"'\n]*$/ };
}

/** A picture of an asset, drawn once it loads. */
export function thumbnail(ref: string, className: string): HTMLElement {
  const box = document.createElement("span");
  box.className = className;
  const id = assetIdOf(ref);
  const { workspace } = store.state;
  if (id)
    void acquireAssetUrl(workspace, id).then((url) => {
      if (url) {
        const image = document.createElement("img");
        image.src = url;
        image.alt = "";
        box.append(image);
      }
      releaseAssetUrl(workspace, id);
    });
  return box;
}

const KINDS = { image: "Image", sound: "Sound", font: "Font" } as const;

function previewDOM(asset: AssetInfo): HTMLElement {
  const el = document.createElement("div");
  el.className = "cm-sp-info";
  const name = document.createElement("div");
  name.textContent = asset.name;
  el.append(name);
  if (asset.kind === "image") el.append(thumbnail(`asset:${asset.id}`, "cm-sp-asset-preview"));
  const origin = document.createElement("div");
  origin.className = "cm-sp-info-origin";
  origin.textContent = `${KINDS[asset.kind]} in Assets`;
  el.append(origin);
  return el;
}

class AssetName extends WidgetType {
  constructor(
    private readonly name: string,
    private readonly ref: string | undefined,
  ) {
    super();
  }

  override eq(other: AssetName) {
    return other.name === this.name && other.ref === this.ref;
  }

  toDOM() {
    const el = document.createElement("span");
    el.className = "cm-sp-asset";
    if (this.ref) el.append(thumbnail(this.ref, "cm-sp-asset-icon"));
    el.append(this.name);
    return el;
  }
}

const REFERENCE = /(["'])(asset:[^"'\n]+)\1/g;

function assetNames(view: EditorView, scene: SceneInfo | undefined): DecorationSet {
  const builder = new RangeSetBuilder<Decoration>();
  if (scene)
    for (const { from, to } of view.visibleRanges)
      for (const m of view.state.sliceDoc(from, to).matchAll(REFERENCE)) {
        const asset = assetOf(m[2]!, scene);
        if (!asset) continue;
        const at = from + m.index + m[0].length;
        const widget = new AssetName(asset.name, asset.kind === "image" ? m[2] : undefined);
        builder.add(at, at, Decoration.widget({ widget, side: 1 }));
      }
  return builder.finish();
}

/** The name of each asset the code refers to, after its reference and on hover. */
export function assetHints(get: () => StringValues | undefined): Extension {
  return [
    ViewPlugin.fromClass(
      class {
        assets: SceneInfo["assets"];
        decorations: DecorationSet;
        constructor(view: EditorView) {
          const scene = get()?.scene;
          this.assets = scene?.assets;
          this.decorations = assetNames(view, scene);
        }
        update(update: ViewUpdate) {
          const scene = get()?.scene;
          if (!update.docChanged && !update.viewportChanged && scene?.assets === this.assets)
            return;
          this.assets = scene?.assets;
          this.decorations = assetNames(update.view, scene);
        }
      },
      { decorations: (plugin) => plugin.decorations },
    ),
    hoverTooltip((view, pos) => {
      const scene = get()?.scene;
      const literal = scene && literalAt(view.state.doc.toString(), pos);
      const asset = literal && assetOf(literal.value, scene);
      if (!asset) return null;
      return {
        pos: literal.from,
        end: literal.to,
        above: true,
        create: () => ({ dom: previewDOM(asset) }),
      };
    }),
  ];
}
