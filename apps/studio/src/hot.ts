/** A value that outlives hot updates of the module that made it: pass that module's `import.meta.hot`. */
export function kept<T>(hot: ImportMeta["hot"], key: string, make: () => T): T {
  if (!hot) return make();
  const data = hot.data as Record<string, T>;
  return (data[key] ??= make());
}

/**
 * The first version of a class, with each hot update's methods copied onto it, so instances
 * made before the update (and registries holding the class) run the new code.
 */
export function keptClass<T extends abstract new (...args: never[]) => object>(
  hot: ImportMeta["hot"],
  key: string,
  made: T,
): T {
  const first = kept(hot, key, () => made);
  if (first !== made)
    for (const name of Reflect.ownKeys(made.prototype))
      if (name !== "constructor")
        Object.defineProperty(
          first.prototype,
          name,
          Object.getOwnPropertyDescriptor(made.prototype, name)!,
        );
  return first;
}
