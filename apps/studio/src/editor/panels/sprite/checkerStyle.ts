import { useSchemeOf } from "../../../theme.ts";

const CHECKERS = {
  light: { backgroundColor: "#ffffff", squares: "#e5e5e5" },
  dark: { backgroundColor: "#262626", squares: "#333333" },
};

export function useCheckerStyle(square = 16) {
  const { backgroundColor, squares } = CHECKERS[useSchemeOf("paint.checker")];
  return {
    backgroundColor,
    backgroundImage: `repeating-conic-gradient(${squares} 0 25%, transparent 0 50%)`,
    backgroundSize: `${square}px ${square}px`,
  };
}
