// Server only: GitHub tokens are encrypted (AES-256-GCM) before they go in the database, tied to their owner's id.

const fromBase64 = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
const toBase64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const encode = (text: string) => new TextEncoder().encode(text);

/** The key's 32 bytes, or undefined when it isn't 32 bytes of base64. */
export function readKey(text: string): Uint8Array<ArrayBuffer> | undefined {
  try {
    const bytes = fromBase64(text.trim());
    return bytes.length === 32 ? bytes : undefined;
  } catch {
    return undefined;
  }
}

const importKey = (key: Uint8Array<ArrayBuffer>) =>
  crypto.subtle.importKey("raw", key, "AES-GCM", false, ["encrypt", "decrypt"]);

export async function seal(key: Uint8Array<ArrayBuffer>, userId: string, text: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: encode(userId) },
    await importKey(key),
    encode(text),
  );
  return `${toBase64(iv)}.${toBase64(new Uint8Array(sealed))}`;
}

/** Undefined when it was sealed with another key or for someone else. */
export async function open(key: Uint8Array<ArrayBuffer>, userId: string, sealed: string) {
  try {
    const [iv, data] = sealed.split(".");
    const text = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: fromBase64(iv!), additionalData: encode(userId) },
      await importKey(key),
      fromBase64(data!),
    );
    return new TextDecoder().decode(text);
  } catch {
    return undefined;
  }
}
