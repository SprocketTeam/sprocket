import { blockParts, findBlock, type BlockDefinition, type ExtensionFields } from "@sprocket/lang";

export function blockLabel(
  extension: string,
  block: string,
  fields: ExtensionFields,
  definition?: BlockDefinition,
) {
  const found = definition ? { block: definition } : findBlock(extension, block);
  if (!found) return `${extension} ${block}`;
  return blockParts(found.block.text)
    .map((part) => {
      if ("word" in part) return part.word;
      const value = fields[part.input];
      const option = found.block.fields?.[part.input]?.options?.find((o) => o.value === value);
      return option?.label ?? (value === undefined ? "()" : String(value));
    })
    .join(" ");
}
