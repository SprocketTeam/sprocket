/** A block that sends typed text to other people. */
export interface FreeChat {
  scriptId: string;
  scriptName: string;
  blockId: string;
  /** What the block does, like "send message". */
  block: string;
  /** The node the text is typed in, or the ask block; missing when the scripts read it from the keyboard. */
  input?: string;
}

/** Where one is, in words: "send message" in Chat.ts, with text from ChatInput. */
export const describeFreeChat = ({ block, scriptName, input }: FreeChat) =>
  `“${block}” in ${scriptName}.ts, with text ${input === undefined ? "from the keyboard" : `from ${input}`}`;
