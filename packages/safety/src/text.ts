import { ANYWHERE, FINE, WHOLE } from "./words.ts";

// What people write where others see it (ADR 0078), for servers only. This is a simple version, so that
// a fork has a filter too. Sprocket's own servers replace this file with a private one that has the same
// functions (`../vite.ts`).

const plain = (text: string) =>
  text
    .normalize("NFKD")
    .replace(/[\p{M}\p{Cf}]/gu, "")
    .toLowerCase();

/** Numbers as the letters they stand for, like 0 for o. */
export const letters = (text: string) =>
  text.replace(/[01345]/g, (digit) => ({ 0: "o", 1: "i", 3: "e", 4: "a", 5: "s" })[digit] ?? digit);

const isRude = (word: string) => {
  const read = FINE.reduce((text, fine) => text.replaceAll(fine, ""), letters(word));
  return (
    !/^\d*$/.test(word) && (WHOLE.includes(read) || ANYWHERE.some((rude) => read.includes(rude)))
  );
};

export const isRudeName = (username: string): boolean =>
  [username.replaceAll("_", ""), ...username.split("_")].some((word) => isRude(word.toLowerCase()));

export const hasRudeWord = (text: string): boolean =>
  plain(text)
    .split(/[^\p{L}\p{N}]+/u)
    .some(isRude);

const ADDRESS =
  /\b[a-z][a-z\d+.-]*:\/\/\S+|\bwww\.\S+|(?<![\w@.-])(?:[\w-]+\.)+(?:com|net|org|gg|io|me|co)(?![\w-])(?:[/?#:]\S*)?/giu;

function isOurs(address: string, domain: string): boolean {
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:/i.test(address) ? address : `https://${address}`);
    const { protocol, username, hostname } = url;
    return (
      protocol === "https:" && !username && (hostname === domain || hostname.endsWith(`.${domain}`))
    );
  } catch {
    return false;
  }
}

/** Finds web addresses, except ones on `domain`. */
export const hasOutsideLink = (text: string, domain: string): boolean =>
  (text.normalize("NFKC").match(ADDRESS) ?? []).some(
    (address) => !isOurs(address.replace(/[.,;:!?)\]]+$/, ""), domain),
  );

/** Finds an invite to a chat app. */
export const hasInvite = (text: string): boolean =>
  /discord(?:\.gg|\.com\/invite|app\.com\/invite)|\bt\.me\//i.test(text);

/** Finds an email, a phone number, or an account to message somewhere else. */
export const hasContact = (text: string): boolean =>
  /[\w.%+-]+@[\w-]+(?:\.[\w-]+)+/.test(text) ||
  /(?<![\d.])(?:\+?1[\s.-]?)?(?:\(\d{3}\)\s?|\d{3}[\s.-])\d{3}[\s.-]?\d{4}(?!\d)/.test(text) ||
  hasInvite(text);

/** One line, without characters that hide, turn text around, or pile up over the lines near it. */
export const cleanLine = (text: string) =>
  text
    .replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, " ")
    // Emoji and some languages need the two joiners.
    .replace(/(?![\u200c\u200d])[\p{Cf}\p{Cs}\p{Co}]/gu, "")
    .replace(/(\p{M}{4})\p{M}+/gu, "$1")
    .replace(/\s+/g, " ")
    .trim();

/** Why other people can't be shown this text, or nothing. `what` starts the sentence ("Your bio"). */
export function publicTextProblem(text: string, what: string, domain: string): string | undefined {
  if (hasRudeWord(text)) return `${what} has a word that isn't allowed.`;
  if (hasContact(text)) return `${what} can't have an email, phone number, or social account.`;
  if (hasOutsideLink(text, domain)) return `${what} can't have a link to another site.`;
}
