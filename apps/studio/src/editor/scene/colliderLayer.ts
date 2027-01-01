import { createRequest } from "../../extensions/requests.ts";

/** The node whose collider shape is being edited in the Scene, like Godot's shape handles. */
export const colliderEditing = createRequest<string | null>(null);
