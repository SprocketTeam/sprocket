// Downloads everything a template's embed needs, the way the embed does: from no origin.

const EXAMPLE = "/examples/web-tools-demo.sprocket";

/** What a live studio doesn't send to embeds, or nothing when they all work. */
export async function embedProblems(studio: string, template = "platformer"): Promise<string[]> {
  const problems: string[] = [];
  const get = async (path: string, anyOrigin = true) => {
    const response = await fetch(new URL(path, studio), {
      headers: { origin: "null" },
      signal: AbortSignal.timeout(20_000),
    }).catch(() => undefined);
    const allowed = response?.headers.get("access-control-allow-origin") === "*";
    if (response?.ok && (allowed || !anyOrigin)) return response;
    problems.push(
      `${path}: ${response ? (response.ok ? "no CORS header" : response.status) : "no answer"}`,
    );
    return undefined;
  };

  const page = await (await get("/embed", false))?.text();
  for (const [, path] of page?.matchAll(/(?:href|src)="([^"]+)"/g) ?? []) await get(path!, false);
  await get(EXAMPLE);
  const project = (await (await get(`/api/templates/${template}`))?.json().catch(() => null)) as {
    assets?: { id: string }[];
  } | null;
  if (project && !project.assets?.length) problems.push(`${template} has no files`);
  for (const { id } of project?.assets ?? [])
    await get(`/api/templates/assets/${encodeURIComponent(id)}`);
  return problems;
}
