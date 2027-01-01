import { PRODUCT } from "@sprocket/course";

export const LEAVE_TITLE = `Leave ${PRODUCT}?`;
export const LEAVE_DETAIL = `This link goes to another site. The ${PRODUCT} team hasn't checked it, so it may not be safe.`;

export const REFUSED_TITLES = {
  off: "Links to other sites are off for this account",
  unknown: "This link couldn't be opened",
  address: "This link can't be opened",
};

export const REFUSED_DETAILS = {
  off: undefined,
  unknown: `${PRODUCT} couldn't check whether this account can open links to other sites. Try again later.`,
  address: "Its address has to start with https:// or http://.",
};
