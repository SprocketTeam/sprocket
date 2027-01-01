const CODE = /<Playground\b[^>]*?\bcode=\{`([\s\S]*?)`\}/g;

/** The code of every `<Playground code={`...`}>` in a page, as the template literal reads. */
export function playgroundCode(source: string) {
  return [...source.matchAll(CODE)].map((match) =>
    match[1]!.replace(/\\(.)/g, (_, c: string) => ({ n: "\n", t: "\t" })[c] ?? c),
  );
}

interface Node {
  type: string;
  name?: string | null;
  attributes?: { type: string; name?: string; value?: unknown }[];
  position?: { start: { offset?: number }; end: { offset?: number } };
  children?: Node[];
}

/** MDX drops leading spaces inside a multi-line attribute, so the code is read from the source. */
export function remarkPlaygroundCode() {
  return (tree: Node, file: { value: unknown }) => {
    const source = String(file.value);
    const visit = (node: Node) => {
      const from = node.position?.start.offset;
      const to = node.position?.end.offset;
      if (node.name === "Playground" && from !== undefined && to !== undefined) {
        const [code] = playgroundCode(source.slice(from, to));
        const attribute = node.attributes?.find((a) => a.name === "code");
        if (code !== undefined && attribute) attribute.value = code;
      }
      node.children?.forEach(visit);
    };
    visit(tree);
  };
}
