import type { ShareAudience } from "@sprocket/course";
import { askStudio } from "./studio.ts";

/** A shared project that people can open now. `userId` never goes to a browser. */
export interface SharedNow {
  id: string;
  name: string;
  userId: string;
  username: string;
  audience: ShareAudience;
  updatedAt: number;
}

/** The ones that aren't shared are left out. Null when the studio doesn't answer. */
export type AskShared = (ids: string[]) => Promise<SharedNow[] | null>;

export const askShared: AskShared = async (ids) => {
  if (!ids.length) return [];
  const response = await askStudio("picked", { method: "POST", body: JSON.stringify({ ids }) });
  const body = response?.ok
    ? ((await response.json().catch(() => null)) as { projects?: SharedNow[] } | null)
    : null;
  return body?.projects ?? null;
};
