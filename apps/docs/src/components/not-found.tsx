import { DefaultNotFound } from "fumadocs-ui/layouts/home/not-found";
import { AccountProvider } from "../lib/account.tsx";
import { Header } from "./header.tsx";

export function NotFound() {
  return (
    <AccountProvider>
      <Header />
      <DefaultNotFound />
    </AccountProvider>
  );
}
