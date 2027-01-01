import type { ExtensionApi } from "@sprocket/lang";

declare global {
  /** Sprocket's API inside an extension's sandbox. */
  const Sprocket: ExtensionApi;
}
