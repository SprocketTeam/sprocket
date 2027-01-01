import type { Extension } from "@sprocket/lang";
import { cloudBlocks } from "../cloud/blocks.ts";
import { cloud } from "../cloud/extension.ts";
import { academy } from "../course/academy.ts";
import { networking, networkingDevtools } from "../networking/extension.ts";
import { devtools } from "./devtools/extension.ts";

/** The extensions this studio ships with. What they add to the window is in `builtInParts.tsx`. */
export const BUILT_INS: Extension[] = [
  academy,
  cloud,
  cloudBlocks,
  networking,
  networkingDevtools,
  devtools,
];
