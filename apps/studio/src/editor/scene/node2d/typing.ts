import { createRequest } from "../../../extensions/requests.ts";

// The Text2D being typed in; its handles are drawn in another pass, so they need to know.
export const typingIn = createRequest<string | null>(null);
