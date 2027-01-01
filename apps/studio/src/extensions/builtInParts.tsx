import { cloudParts } from "../cloud/parts.tsx";
import type { StudioParts } from "./parts.ts";

/** What the studio's own extensions add to its window. A studio without accounts leaves out Cloud here, in `builtIns.ts`, and in `builtInCommands.ts`. */
export const BUILT_IN_PARTS: StudioParts[] = [cloudParts];
