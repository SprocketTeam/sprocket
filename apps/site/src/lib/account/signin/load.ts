import { createServerFn } from "@tanstack/react-start";
import { confirmLoad, signInLoad } from "#lib/server/signInLoad.ts";

export const loadSignIn = createServerFn()
  .validator((search: unknown) => (typeof search === "string" ? search : ""))
  .handler(({ data }) => signInLoad(data));

export const loadConfirm = createServerFn()
  .validator((search: unknown) => (typeof search === "string" ? search : ""))
  .handler(({ data }) => confirmLoad(data));
