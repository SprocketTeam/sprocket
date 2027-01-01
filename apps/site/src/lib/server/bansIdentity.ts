// Emails and provider accounts of banned people, kept only as keyed hashes (ADR 0081).

/** One spelling for every address that reaches the same inbox. */
export function tidyEmail(email: string): string {
  const text = email.trim().toLowerCase().normalize("NFKC");
  const at = text.lastIndexOf("@");
  if (at < 0) return text;
  const domain = text.slice(at + 1).replace(/^googlemail\.com$/, "gmail.com");
  const whole = text.slice(0, at);
  let name = whole.split("+")[0] || whole;
  if (domain === "gmail.com") name = name.replaceAll(".", "");
  return `${name}@${domain}`;
}

/** `kind` is "email", or the provider whose account it is. */
export async function identityHash(secret: string, kind: string, value: string): Promise<string> {
  const encode = (text: string) => new TextEncoder().encode(text);
  const key = await crypto.subtle.importKey(
    "raw",
    encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const text = kind === "email" ? `email:${tidyEmail(value)}` : `account:${kind}:${value}`;
  const bytes = new Uint8Array(await crypto.subtle.sign("HMAC", key, encode(`ban:${text}`)));
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${kind === "email" ? "email" : "account"}:${hex}`;
}

export function identitiesOf(
  secret: string,
  email: string,
  accounts: { providerId: string; accountId: string }[],
): Promise<string[]> {
  return Promise.all([
    // A child's is only a placeholder.
    ...(email.endsWith(".invalid") ? [] : [identityHash(secret, "email", email)]),
    ...accounts
      .filter(({ providerId }) => providerId !== "credential")
      .map(({ providerId, accountId }) => identityHash(secret, providerId, accountId)),
  ]);
}
