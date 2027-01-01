// The age screen (ADRs 0034 and 0074). An adult's birth month is only used to answer. An account under 18 keeps the month they turn 18.

export const AGE_COOKIE = "sprocket-ag";
export const MIN_AGE = 13;
export const ADULT_AGE = 18;

/** `teen` is 13 to 17, and `under` is too young for an account. */
export type AgeVerdict = "adult" | "teen" | "under";

const LIFETIME: Record<AgeVerdict, number> = {
  adult: 60 * 60,
  teen: 24 * 60 * 60,
  under: 24 * 60 * 60,
};

/** Whole years since a birth month, counting the birth month itself as not yet passed. */
export function ageInYears(year: number, month: number, today: Date): number {
  const years = today.getUTCFullYear() - year;
  return today.getUTCMonth() + 1 > month ? years : years - 1;
}

export function verdictFor(year: number, month: number, today: Date): AgeVerdict {
  const age = ageInYears(year, month, today);
  return age >= ADULT_AGE ? "adult" : age >= MIN_AGE ? "teen" : "under";
}

const monthOf = (year: number, month: number) => `${year}-${String(month).padStart(2, "0")}`;

/** The first month someone counts as 18, like "2031-05": the one after their birth month. */
export const adultFrom = (year: number, month: number) =>
  month === 12 ? monthOf(year + ADULT_AGE + 1, 1) : monthOf(year + ADULT_AGE, month + 1);

export const thisMonth = (today: Date) => monthOf(today.getUTCFullYear(), today.getUTCMonth() + 1);

export interface AgeAnswer {
  verdict: AgeVerdict;
  /** Only for people under 18. */
  adultFrom?: string;
}

export function answerFor(year: number, month: number, today: Date): AgeAnswer {
  const verdict = verdictFor(year, month, today);
  return verdict === "adult" ? { verdict } : { verdict, adultFrom: adultFrom(year, month) };
}

/** The month and year someone typed, or nothing when it isn't a real one. */
export function birthMonth(body: unknown, today: Date): { year: number; month: number } | null {
  if (!body || typeof body !== "object") return null;
  const { year, month } = body as { year?: unknown; month?: unknown };
  const [y, m] = [Number(year), Number(month)];
  const thisYear = today.getUTCFullYear();
  if (!Number.isInteger(y) || !Number.isInteger(m)) return null;
  return m >= 1 && m <= 12 && y >= thisYear - 120 && y <= thisYear ? { year: y, month: m } : null;
}

// Encrypted, not just signed: the value says nothing about the answer, and can't be changed.
async function key(secret: string): Promise<CryptoKey> {
  const raw = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`age-gate:${secret}`));
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
}

const base64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");

function fromBase64url(value: string): Uint8Array | undefined {
  try {
    const binary = atob(value.replaceAll("-", "+").replaceAll("_", "/"));
    return Uint8Array.from(binary, (c) => c.charCodeAt(0));
  } catch {
    return undefined;
  }
}

export async function ageCookie(secret: string, answer: AgeAnswer, now: number, secure: boolean) {
  const { verdict, adultFrom: month = "" } = answer;
  const maxAge = LIFETIME[verdict];
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = new TextEncoder().encode(`${verdict}.${Math.floor(now / 1000) + maxAge}.${month}`);
  const sealed = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await key(secret), data),
  );
  const value = base64url(new Uint8Array([...iv, ...sealed]));
  return `${AGE_COOKIE}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`;
}

function cookieValue(header: string | null | undefined, name: string): string | undefined {
  for (const part of header?.split(";") ?? []) {
    const [cookie, ...rest] = part.trim().split("=");
    if (cookie === name) return rest.join("=");
  }
  return undefined;
}

/** The answer a request's age cookie carries, if it's signed and not expired. */
export async function readAgeCookie(
  secret: string,
  cookieHeader: string | null | undefined,
  now: number,
): Promise<AgeAnswer | undefined> {
  const value = cookieValue(cookieHeader, AGE_COOKIE);
  const bytes = value && fromBase64url(value);
  if (!bytes || bytes.length <= 12) return undefined;
  let plain: string;
  try {
    const opened = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: bytes.slice(0, 12) },
      await key(secret),
      bytes.slice(12),
    );
    plain = new TextDecoder().decode(opened);
  } catch {
    return undefined;
  }
  const [verdict, expires, month] = plain.split(".");
  if ((verdict !== "adult" && verdict !== "teen" && verdict !== "under") || !expires)
    return undefined;
  if (Number(expires) * 1000 < now) return undefined;
  return month ? { verdict, adultFrom: month } : { verdict };
}
