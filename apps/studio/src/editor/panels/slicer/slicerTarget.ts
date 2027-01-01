import { createRequest } from "../../../extensions/requests.ts";

/** The image the Slicer shows: the one last picked in Assets or the Explorer, or a selected Sprite's. */
export const slicerImage = createRequest<string | null>(null);
