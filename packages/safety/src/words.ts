// A short list, so that a fork has a filter too. Sprocket's own servers have fuller
// ones for more languages (`../vite.ts`).

/** Nothing ordinary contains these. */
export const ANYWHERE = [
  "asshole",
  "bitch",
  "cunt",
  "fuck",
  "nigga",
  "nigger",
  "shithead",
  "slut",
  "whore",
];

/** Ordinary names and words contain these, so only the word itself counts. */
export const WHOLE = ["ass", "cock", "dick", "fag", "kys", "porn", "rape", "sex", "shit"];

/** Ordinary words that would match. */
export const FINE = ["scunthorpe"];
