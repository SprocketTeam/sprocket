import type * as lang from "@sprocket/lang";

// Stands in for the readers and printers of code (`player.ts`): a player runs the program tree, and
// nothing in it shows or reads a script's text.
const unread = { problem: { message: "This isn't part of an exported page.", from: 0, to: 0 } };
const unprinted = () => ({ code: "", lines: new Map<string, number>() });

export const parseTypeScript: typeof lang.parseTypeScript = () => unread;
export const parseExpressionText: typeof lang.parseExpressionText = () => unread;
export const printTypeScript: typeof lang.printTypeScript = unprinted;
export const printPython: typeof lang.printPython = unprinted;
export const printExpression: typeof lang.printExpression = () => "";
export const printType: typeof lang.printType = () => "";
export const reformatTypeScript: NonNullable<lang.ViewLanguage["reformat"]> = () => undefined;
