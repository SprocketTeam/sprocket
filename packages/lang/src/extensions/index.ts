import { registerExtension } from "../extensions.ts";
import { pacer } from "./pacer.ts";

/** Blocks that are part of Sprocket, kept as extensions so saved projects still find them. */
export const CORE_EXTENSIONS = [pacer];
for (const extension of CORE_EXTENSIONS) registerExtension(extension);
