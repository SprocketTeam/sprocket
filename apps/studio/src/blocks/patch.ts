import * as Blockly from "blockly/core";

type Method<This, Args extends unknown[], Ret> = (this: This, ...args: Args) => Ret;
type AnyMethod = Method<unknown, unknown[], unknown>;
type Wrap = (original: AnyMethod) => AnyMethod;

// Kept on globalThis so the originals survive hot updates of this module too.
const layers: WeakMap<object, Map<string, { original: AnyMethod; wraps: Map<string, Wrap> }>> = ((
  globalThis as Record<symbol, unknown>
)[Symbol.for("sprocket.patches")] ??= new WeakMap()) as never;

/**
 * Replaces a method Blockly declares protected or private; the caller spells out its signature.
 * Patching again under the same key swaps that layer in place, so a hot update doesn't stack.
 */
export function patchMethod<This extends object, Args extends unknown[], Ret>(
  key: string,
  proto: object,
  name: string,
  wrap: (original: Method<This, Args, Ret>) => Method<This, Args, Ret>,
) {
  // Blockly's declarations hide these members, so there is no honest type to read them through.
  const target = proto as Record<string, AnyMethod>;
  let methods = layers.get(proto);
  if (!methods) layers.set(proto, (methods = new Map()));
  let patched = methods.get(name);
  if (!patched) methods.set(name, (patched = { original: target[name]!, wraps: new Map() }));
  patched.wraps.set(key, wrap as unknown as Wrap);
  let method = patched.original;
  for (const layer of patched.wraps.values()) method = layer(method);
  target[name] = method;
}

/** A typed view of members Blockly or a plugin declares private. */
export function internals<T extends object>(target: object): T {
  return target as T;
}

export type MenuOption =
  | Blockly.ContextMenuRegistry.ContextMenuOption
  | (Blockly.ContextMenuRegistry.LegacyContextMenuOption & { submenu?: MenuOption[] })
  | { separator: true };

// generateContextMenu is protected in Blockly's types.
export function patchContextMenu(
  key: string,
  transform: (block: Blockly.BlockSvg, options: MenuOption[] | null) => MenuOption[] | null,
) {
  patchMethod<Blockly.BlockSvg, [Event], MenuOption[] | null>(
    key,
    Blockly.BlockSvg.prototype,
    "generateContextMenu",
    (original) =>
      function (e) {
        return transform(this, original.call(this, e));
      },
  );
}
