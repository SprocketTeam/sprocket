import { createContext } from "react";

/** What the rows of an open list ask of the Dropdown or Combobox it belongs to. */
export interface PickList {
  value: string;
  /** What's typed to find an option; empty shows them all. */
  query: string;
  /** Moves the highlight to a row, like the mouse passing over it. */
  point(row: HTMLElement): void;
  /** Takes a value and closes the list; null only closes it. */
  choose(value: string | null): void;
}

export const PickContext = createContext<PickList | null>(null);

export const matches = (text: string, query: string) =>
  text.toLowerCase().includes(query.trim().toLowerCase());

export const POPUP =
  "flex flex-col overflow-hidden scheme-light rounded-xl border border-zinc-200 bg-white text-[15px] text-zinc-900 shadow-lg";
export const FOOTER = "flex flex-none flex-col border-t border-current/10 p-1";
export const ROW =
  "flex cursor-default items-center gap-2 rounded-lg px-3 py-1.5 text-left data-active:bg-current/8 aria-disabled:opacity-50";
/** The Dropdown and Combobox box when nothing styles it. */
export const BOX = "relative self-start rounded-[10px] border border-zinc-300 bg-white";
