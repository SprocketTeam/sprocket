import { createRequest } from "../../extensions/requests.ts";

// A short note in the status bar for a couple of seconds.
export const statusNote = createRequest<{ text: string; at: number } | null>(null);

export const showStatusNote = (text: string) => statusNote.set({ text, at: Date.now() });
