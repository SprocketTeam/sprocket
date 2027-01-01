import { isBaseId, isFileId } from "../../../project/model.ts";

/** A script that isn't on a scene's node is inspected through its stand-in: a class's base, or a file. */
export const isStandIn = (id: string) => isFileId(id) || isBaseId(id);
