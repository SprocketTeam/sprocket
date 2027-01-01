import type { Extension } from "@sprocket/lang";

// Set by the block editor, which the exported player leaves out.
const hook: { define?: (extension: Extension) => void } = import.meta.hot?.data.hook ?? {};
if (import.meta.hot) {
  import.meta.hot.data.hook = hook;
  import.meta.hot.accept();
}

export function onExtensionRegistered(listener: (extension: Extension) => void) {
  hook.define = listener;
}

export const defineExtensionBlocks = (extension: Extension) => hook.define?.(extension);
