// Stands in for `cloudflare:workers` in the desktop build, which has no Worker.
export const env: Record<string, unknown> = {};
export const waitUntil: (work: Promise<unknown>) => void = () => {};
