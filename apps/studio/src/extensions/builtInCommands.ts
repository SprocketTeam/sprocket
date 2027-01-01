import { CLOUD_COMMANDS } from "../cloud/commands.ts";
import type { Command } from "../editor/shell/commands.ts";

/** The studio commands that come from its own extensions. */
export const BUILT_IN_COMMANDS: Command[] = [...CLOUD_COMMANDS];
