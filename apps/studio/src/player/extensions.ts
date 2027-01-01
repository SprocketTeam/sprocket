import { registerExtension } from "@sprocket/lang";
import { cloudBlocks } from "../cloud/blocks.ts";
import { networking } from "../networking/extension.ts";

// Only the built-in extensions with blocks. Installed ones live in the studio's storage, and the
// studio's own list (`extensions/installed.ts`) brings the sandbox, Source Control, and tests.
for (const extension of [cloudBlocks, networking]) registerExtension(extension);
