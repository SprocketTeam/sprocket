import { RiAccountCircleLine, RiLoginBoxLine } from "@remixicon/react";
import { cn } from "@sprocket/ui/lib/utils";
import { Callout } from "fumadocs-ui/components/callout";
import { buttonVariants } from "fumadocs-ui/components/ui/button";
import { ThemeSwitch, type ThemeSwitchProps } from "fumadocs-ui/layouts/shared/slots/theme-switch";
import { siteUrl } from "@sprocket/course";
import { lazy, Suspense, type ReactNode } from "react";
import { accountHref, cloudHref, signInHref, useAccount } from "../lib/account.tsx";

// Only for someone signed in, so nobody else loads the menu.
const AccountMenu = lazy(() => import("./account-menu.tsx"));

/** Sits left of the theme switch in the sidebar's footer, where Fumadocs puts icon links. */
export function AccountButton() {
  const state = useAccount();
  const icon = buttonVariants({ size: "icon-sm", variant: "ghost" });
  if (state.status === "loading" || state.status === "unavailable")
    return <span className={cn(icon, "invisible")} aria-hidden />;
  if (state.status === "signed-out")
    return (
      <a href={signInHref()} className={icon} aria-label="Sign in">
        <RiLoginBoxLine />
      </a>
    );
  return (
    <Suspense fallback={<span className={cn(icon, "invisible")} aria-hidden />}>
      <AccountMenu account={state.account} className={cn(icon, "rounded-full")} />
    </Suspense>
  );
}

/** The layout's theme switch, with the account button before it. */
export function ThemeSwitchWithAccount(props: ThemeSwitchProps) {
  return (
    <>
      <AccountButton />
      <ThemeSwitch {...props} />
    </>
  );
}

/** Shown only to someone signed in, once the page knows. */
export function SignedIn({ children }: { children: ReactNode }) {
  return useAccount().status === "signed-in" ? children : null;
}

/** Shown only to someone signed out, once the page knows. */
export function SignedOut({ children }: { children: ReactNode }) {
  return useAccount().status === "signed-out" ? children : null;
}

function SignInPrompt({ children }: { children: ReactNode }) {
  return (
    <Callout icon={<RiAccountCircleLine className="size-5" />} title="Signed out">
      {children} <a href={signInHref()}>Sign in</a>
    </Callout>
  );
}

function megabytes(bytes: number): string {
  const mb = bytes / 1_000_000;
  if (mb >= 1000) return `${(mb / 1000).toFixed(1)} GB`;
  return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`;
}

function storage(mb: number): string {
  return mb >= 1000 ? `${mb / 1000} GB` : `${mb} MB`;
}

function YourCallout({ children }: { children: ReactNode }) {
  return (
    <Callout icon={<RiAccountCircleLine className="size-5" />} title="Your account">
      {children}
    </Callout>
  );
}

/** The reader's plan, or how to see it. */
export function YourPlan() {
  const state = useAccount();
  if (state.status === "signed-out")
    return <SignInPrompt>Sign in to see which plan you're on.</SignInPrompt>;
  if (state.status !== "signed-in" || !state.account.plan) return null;
  const { plan, organizations = [] } = state.account;
  const through = plan.id === "organization" && organizations.length > 0;
  return (
    <YourCallout>
      You're on <strong>{plan.name}</strong>
      {through && <> through {organizations.map((o) => o.name).join(", ")}</>}, with{" "}
      {storage(plan.storageMb)} in Sprocket Cloud.{" "}
      {plan.id === "free" ? (
        <a href={accountHref("#plan")}>Compare plans</a>
      ) : (
        <a href={accountHref("#plan")}>Your plan</a>
      )}
    </YourCallout>
  );
}

/** How much of Sprocket Cloud the reader uses, or how to see it. */
export function YourCloud() {
  const state = useAccount();
  if (state.status === "signed-out")
    return <SignInPrompt>Sign in to see how much of Sprocket Cloud you use.</SignInPrompt>;
  if (state.status !== "signed-in" || !state.account.plan) return null;
  const { plan, usage } = state.account;
  return (
    <YourCallout>
      {usage ? (
        <>
          You keep {usage.projects} {usage.projects === 1 ? "project" : "projects"} in Sprocket
          Cloud, using {megabytes(usage.bytes)} of {storage(plan.storageMb)} on{" "}
          <strong>{plan.name}</strong>.
        </>
      ) : (
        <>
          You have {storage(plan.storageMb)} in Sprocket Cloud on <strong>{plan.name}</strong>.
        </>
      )}{" "}
      <a href={cloudHref()}>Your projects</a>
    </YourCallout>
  );
}

/** The organizations the reader is in. */
export function YourOrganizations() {
  const state = useAccount();
  if (state.status === "signed-out")
    return <SignInPrompt>Sign in to see the organizations you're in.</SignInPrompt>;
  if (state.status !== "signed-in") return null;
  const organizations = state.account.organizations ?? [];
  return (
    <YourCallout>
      {organizations.length === 0 ? (
        "You're not in an organization."
      ) : (
        <>
          You're a member of{" "}
          {organizations.map((o, i) => (
            <span key={o.slug}>
              {i > 0 && ", "}
              <a href={`${siteUrl()}/dashboard/organizations/${o.slug}`}>{o.name}</a>
            </span>
          ))}
          .
        </>
      )}
    </YourCallout>
  );
}
