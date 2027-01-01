let off: () => boolean = () => false;

/** Rooms put people who don't know each other together, so a child's account can't join one (ADR 0079). */
export const setRoomsOff = (read: () => boolean) => {
  off = read;
};
export const roomsOff = () => off();
