import { useEffect } from "react";
import { PRODUCT } from "@sprocket/course";

/** A route's `head`: the title, with the product's name after it unless `whole`. */
export function pageHead(title: string, options: { description?: string; whole?: boolean } = {}) {
  const { description, whole } = options;
  return {
    meta: [
      { title: whole ? title : `${title} - ${PRODUCT}` },
      ...(description ? [{ name: "description", content: description }] : []),
    ],
  };
}

/** For a page whose title changes as someone goes through it. */
export function useTitle(title: string) {
  useEffect(() => {
    document.title = `${title} - ${PRODUCT}`;
  }, [title]);
}
