import { siteUrl } from "@sprocket/course";
import { createContext, use, useEffect, useState, type ReactNode } from "react";

export interface DocsAccount {
  user: { name: string; username?: string | null; email: string; image: string | null } | null;
  plan?: { id: string; name: string; storageMb: number };
  /** Null when the studio didn't answer. */
  usage?: { projects: number; bytes: number } | null;
  organizations?: { name: string; slug: string }[];
}

/** `loading` until the page asks after it hydrates, so the server render is the same for everyone. */
export type AccountState =
  | { status: "loading" }
  | { status: "unavailable" }
  | { status: "signed-out" }
  | { status: "signed-in"; account: DocsAccount & { user: NonNullable<DocsAccount["user"]> } };

const AccountContext = createContext<AccountState>({ status: "loading" });

export function AccountProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AccountState>({ status: "loading" });
  useEffect(() => {
    let live = true;
    void fetch("/api/account", { headers: { accept: "application/json" } })
      .then((response) => (response.ok ? (response.json() as Promise<DocsAccount>) : null))
      .catch(() => null)
      .then((account) => {
        if (!live) return;
        if (!account) setState({ status: "unavailable" });
        else if (!account.user) setState({ status: "signed-out" });
        else setState({ status: "signed-in", account: { ...account, user: account.user } });
      });
    return () => {
      live = false;
    };
  }, []);
  return <AccountContext value={state}>{children}</AccountContext>;
}

export function useAccount(): AccountState {
  return use(AccountContext);
}

/** The site's sign-in page, coming back to this page after. */
export function signInHref(): string {
  if (typeof window === "undefined") return `${siteUrl()}/signin`;
  return `${siteUrl()}/signin?next=${encodeURIComponent(window.location.href)}`;
}

/** Signs out on the site, then comes back to this page. */
export function signOutHref(): string {
  if (typeof window === "undefined") return `${siteUrl()}/signout`;
  return `${siteUrl()}/signout?next=${encodeURIComponent(window.location.href)}`;
}

export function homeHref(): string {
  return `${siteUrl()}/dashboard`;
}

export function cloudHref(): string {
  return `${siteUrl()}/dashboard/cloud`;
}

export function accountHref(hash = ""): string {
  return `${siteUrl()}/dashboard/account${hash}`;
}
