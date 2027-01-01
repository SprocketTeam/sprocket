import type { Language, ViewLanguage } from "./language.ts";
import { python } from "./python/language.ts";
import { typescript } from "./typescript/language.ts";

export type {
  Highlight,
  Language,
  MachineLanguage,
  PrintContext,
  ViewLanguage,
} from "./language.ts";
export { python, typescript };

const registry = new Map<string, Language>();

export function registerLanguage(language: Language) {
  if (registry.has(language.id))
    throw new Error(`A language named ${language.id} is already registered`);
  registry.set(language.id, language);
  return () => {
    if (registry.get(language.id) === language) registry.delete(language.id);
  };
}

export const getLanguage = (id: string) => registry.get(id);

export const languages = () => [...registry.values()];

export const viewLanguages = () => languages().filter((l): l is ViewLanguage => l.kind === "view");

registerLanguage(typescript);
registerLanguage(python);
