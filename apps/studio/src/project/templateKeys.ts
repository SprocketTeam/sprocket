import { SCHEMA } from "./model.ts";

// Where templates are in the studio's storage. Each format has its own place, so a version that is
// rolled back to finds the templates that it can open.

export const templateKey = (id: string) => `templates/v${SCHEMA}/${id}.sprocket`;
export const templateAssetKey = (id: string) => `templates/assets/${id}`;
