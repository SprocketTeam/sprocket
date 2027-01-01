import { describeType, isSprocketType, printType, type Type } from "@sprocket/lang";

export function explainType(type: Type): React.ReactNode {
  return (
    <span className="block">
      <code className="font-mono font-semibold">
        {isSprocketType(type) ? describeType(type) : printType(type)}
      </code>
      : {describe(type)}
    </span>
  );
}

function describe(type: Type): string {
  switch (type.kind) {
    case "number":
      return "any number, like 3, -1, or 2.5.";
    case "text":
      return "letters, words, or emoji, written in quotes like “hi”. Short for “a string of characters”. Blocks call it text.";
    case "color":
      return "a custom Sprocket type for colors. It's text holding a CSS color, like “#ff8800” or “red”.";
    case "image":
      return "a custom Sprocket type for pictures: one of the project's images, or where one is on the web. It's text underneath.";
    case "font":
      return "a custom Sprocket type for fonts: one of the project's fonts. It's text underneath.";
    case "sound":
      return "a custom Sprocket type for sounds: the name of a sound on a node's Audio modifier. It's text underneath.";
    case "scene":
      return "a custom Sprocket type for scenes: the name of one of the project's scenes. It's text underneath.";
    case "boolean":
      return "a binary value of either true or false, named after the mathematician George Boole.";
    case "void":
      return "no value at all. A function that returns nothing just does something. Blocks call it nothing.";
    case "list":
      return `${describeType(type.element)} values in order, as many as you like. Blocks call it ${describeType(type)}.`;
    case "record":
      return "a record type made in this project: one value with named fields.";
    case "instance":
      return "an object made from a class in this project, or a copy of a prefab.";
    case "union":
      return `a value that can be any one of these: ${type.options.map(describeType).join(", ")}. Blocks join them with “or”.`;
    case "store":
      return `saved data: ${describeType(type.value)} values, each under a text key, still there the next time the app runs.`;
    case "any":
      return "no type: any value goes, and nothing checks it. Pick a real type when you can, so mistakes show up as you build.";
  }
}
