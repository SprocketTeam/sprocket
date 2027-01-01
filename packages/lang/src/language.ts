import type { Program, SceneInfo } from "./ast.ts";

export interface PrintResult {
  code: string;
  lines: Map<string, number>;
  /** The lines of each disabled block, trimmed, so reading the text can turn them back into it. */
  disabled?: string[][];
  /** For each of those, the lines of the statements in it, which stay disabled when only the rest is turned on. */
  inDisabled?: string[][][];
}

export interface PrintOptions {
  /** The script's name. A game's script prints as the class it is (ADR 0022): `class <className> extends <its node's type>`; it also keys saved variables. */
  className?: string;
  /** How it's laid out. Without one, every `if` has braces and nothing is spaced apart. */
  style?: CodeStyle;
}

/** Where an `if` that does one thing puts it: in braces, beside the `if`, or under it. */
export type ShortIf = "braces" | "sameLine" | "nextLine";

export interface CodeStyle {
  /** An empty line around each `if`, loop, and other block with code inside. */
  spaceBlocks: boolean;
  /** `mixed` keeps `return`, `break`, and `continue` beside the `if`, and puts the rest under it. */
  shortIfs: ShortIf | "mixed";
  semicolons: boolean;
  singleQuotes: boolean;
}

/** A problem in text, as offsets into it. */
export interface TextProblem {
  message: string;
  from: number;
  to: number;
}

/** Code that reads, but likely isn't what was meant. */
export interface TextWarning extends TextProblem {
  /** Text to put at `from` that settles it. */
  fix?: { label: string; insert: string };
}

export interface ParseOptions {
  scene?: SceneInfo;
  /** The script's name, as for printing. */
  className?: string;
  /** The program the text was printed from: its ids, notes and the types text can't show are kept. */
  previous?: Program;
  newId?: () => string;
}

/** Where each node of a parsed program came from in the text, by id. */
export type TextSpans = Map<string, { from: number; to: number }>;

export type ParseResult =
  /** `server`: the text starts with "use server". */
  | {
      program: Program;
      spans: TextSpans;
      /** All the text of each statement and member, with the lines that save a variable. */
      units: TextSpans;
      server: boolean;
      warnings?: TextWarning[];
      problem?: undefined;
    }
  | { problem: TextProblem };

/** Words the text view colors as a block category (`if` is "control"), on top of the grammar's own. */
export interface Highlight {
  grammar: string;
  words: Record<string, string>;
  calls: Record<string, string>;
  extensionNames?: RegExp;
}

export interface PrintContext {
  asyncFunctions?: Set<string>;
  scene?: SceneInfo;
  className?: string;
  style?: CodeStyle;
}

interface LanguageInfo {
  id: string;
  name: string;
  extension: string;
  highlight: Highlight;
}

/** Prints and parses the shared program tree (ADR 0020). */
export interface ViewLanguage extends LanguageInfo {
  kind: "view";
  print(program: Program, context?: PrintContext): PrintResult;
  /** Without one, the view is read-only. */
  parse?: (text: string, context?: ParseOptions) => ParseResult;
  /** Text for a changed program that keeps the layout of what didn't change, or undefined when it can't. */
  reformat?: (text: string, program: Program, context?: PrintContext) => string | undefined;
}

/** Has its own runtime instead of the program tree; each step is a place the debugger can pause. */
export interface MachineLanguage extends LanguageInfo {
  kind: "machine";
  run(source: string): Iterator<void>;
}

export type Language = ViewLanguage | MachineLanguage;
