// What other people may do with a shared project (ADR 0120). The ids are saved, so one can be added
// but never renamed. Whether someone can press Make a Copy is apart from this (`ShareAccess`).

export const LICENSES = [
  {
    id: "reserved",
    name: "All rights reserved",
    allows: "Ask first before sharing it, or anything made from it",
    url: null,
  },
  {
    id: "cc-by",
    name: "Give credit",
    allows: "Anyone can share and change it, also to sell, if they say who made it",
    short: "CC BY 4.0",
    url: "https://creativecommons.org/licenses/by/4.0/",
  },
  {
    id: "cc-by-sa",
    name: "Give credit and share alike",
    allows: "The same, and what they make from it has to have this license too",
    short: "CC BY-SA 4.0",
    url: "https://creativecommons.org/licenses/by-sa/4.0/",
  },
  {
    id: "mit",
    name: "Open source",
    allows: "Anyone can use its code in anything, if they keep the license with it",
    short: "MIT License",
    url: "https://opensource.org/license/mit",
  },
  {
    id: "cc0",
    name: "Public domain",
    allows: "Anyone can do anything with it, without credit",
    short: "CC0 1.0",
    url: "https://creativecommons.org/publicdomain/zero/1.0/",
  },
] as const;

export type License = (typeof LICENSES)[number]["id"];

/** Someone who didn't choose keeps all rights. */
export const readLicense = (asked: unknown, was: License = "reserved"): License =>
  LICENSES.find(({ id }) => id === asked)?.id ?? was;

export const licenseOf = (id: unknown) =>
  LICENSES.find((license) => license.id === readLicense(id))!;
