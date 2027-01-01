/** The Community Guidelines in a few lines. The rules are the same for everyone, in words for each age. */
export const OVERVIEW = {
  younger: [
    "Be kind. Don't bully, threaten, or insult anyone.",
    "Keep private things private, like your real name, address, phone number, and school.",
    "No swearing, and nothing gory or only for adults.",
    "Say whose work you used, and use only what you may.",
    "If something isn't right, press Report, and tell an adult you trust.",
  ],
  older: [
    "No harassment, threats, hate, or slurs.",
    "No sexual content, gore, or swearing in anything you share.",
    "Don't share anyone's personal information.",
    "Use only work that you made or may use, and give credit.",
    "Press Report when something breaks the rules. Many people here are young.",
  ],
};

export type Reader = keyof typeof OVERVIEW;

/** Someone whose age Sprocket doesn't know gets the words for younger people. */
export const readerOf = (ageGroup: string | null | undefined): Reader =>
  ageGroup === "adult" ? "older" : "younger";
