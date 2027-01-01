// People type names, descriptions, and IDs, so each file format gets its own escape here.

// Inside <script> and <style>, only these sequences can end the element early.
export const safeScript = (js: string) =>
  js.replace(/<\/(script)/gi, "<\\/$1").replace(/<!--/g, "<\\!--");
export const safeStyle = (css: string) => css.replace(/<\/(style)/gi, "<\\/$1");
export const safeJson = (value: unknown) =>
  JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");

/** For HTML text and quoted attributes. */
export const escapeHtml = (text: string) =>
  text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

/** A quoted TOML string. JSON's escapes are TOML's too, except for DEL. */
export const tomlString = (text: string) => JSON.stringify(text).replace(/\x7f/g, "\\u007f");

/** One line of Markdown that shows as typed. */
export const markdownText = (text: string) =>
  text.replace(/[\r\n]+/g, " ").replace(/[\\`*_{}[\]()<>#+\-.!|~&:@/]/g, "\\$&");

/** Lowercase letters, digits, and dashes, starting with a letter: safe in a package name or path. */
export function slug(text: string, fallback = "app") {
  const base = text
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^[^a-z]+|-+$/g, "")
    .slice(0, 50)
    .replace(/-+$/, "");
  return base || fallback;
}

/** A short name for bytes, so a changed file gets a new address. Not for security. */
export function fingerprint(bytes: Uint8Array): string {
  let a = 0xdeadbeef ^ bytes.length;
  let b = 0x41c6ce57 ^ bytes.length;
  for (let i = 0; i < bytes.length; i++) {
    a = Math.imul(a ^ bytes[i]!, 2654435761);
    b = Math.imul(b ^ bytes[i]!, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (b >>> 0).toString(16).padStart(8, "0") + (a >>> 0).toString(16).padStart(8, "0");
}
