export const isTypeScript = (name: string) => /\.(c|m)?ts(\?.*)?$/i.test(name);

/** Extensions can be written in TypeScript: types are removed here, before the sandbox sees it. */
export async function toJavaScript(name: string, code: string): Promise<string> {
  if (!isTypeScript(name)) return code;
  const { transform } = await import("sucrase");
  try {
    return transform(code, { transforms: ["typescript"], disableESTransforms: true }).code;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`It has a TypeScript error: ${message}`);
  }
}
