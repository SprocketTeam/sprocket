import { passkey } from "@better-auth/passkey";
import { twoFactor } from "better-auth/plugins";
import { APP_PATHS, appProvider, apps, PROVIDER_PATHS_OFF, type AppsOptions } from "./apps.ts";
import { bans, type BanOptions } from "./bans.ts";
import { childAccounts, type ChildOptions } from "./childAccounts.ts";
import { emailLinks, type EmailLinkOptions } from "./emailLinks.ts";
import { signUpRoom, type RoomOptions } from "./signUpRoom.ts";
import { accountSwitching, type SwitchingOptions } from "./switching.ts";
import { teenAccounts } from "./teenAccounts.ts";
import { passkeyRules, passkeySite, signInMethods } from "./signInMethods.ts";

// Apart from `auth.ts`, which needs the Worker, so the tests run the same set.

interface Options {
  site: string;
  cookieDomain: string | undefined;
  origins: string[];
  /** The social providers that are set up. */
  providers: () => string[];
  apps: AppsOptions;
  children: Omit<ChildOptions, "site">;
  room: RoomOptions;
  bans: BanOptions;
  leaving: EmailLinkOptions["leaving"];
  changing: EmailLinkOptions["changing"];
  switching: SwitchingOptions;
}

export const accountPlugins = ({
  site,
  cookieDomain,
  origins,
  providers,
  apps: app,
  children,
  room,
  bans: banning,
  leaving,
  changing,
  switching,
}: Options) =>
  [
    passkey({ rpName: "Sprocket", ...passkeySite(site, cookieDomain, origins), ...passkeyRules }),
    // Before two-factor authentication, which takes the session away until there's a code.
    accountSwitching(switching),
    // Before the OAuth provider, which goes on to the app as soon as it sees a session.
    twoFactor({ issuer: "Sprocket" }),
    signInMethods({ providers }),
    teenAccounts(),
    // First, so a banned person hears that instead of a full waitlist.
    bans(banning),
    signUpRoom(room),
    emailLinks({ site, send: children.send, leaving, changing }),
    childAccounts({ site, ...children }),
    appProvider(),
    apps(app),
  ] as const;

/**
 * Someone who got into an account mustn't be able to sign its owner out and stay in, so signing out
 * other devices always signs out this one too. The list has every session's token in it.
 */
const SESSION_PATHS_OFF = ["/revoke-session", "/revoke-other-sessions", "/list-sessions"];

export const pathsOff = (appsOpen: boolean) => [
  ...SESSION_PATHS_OFF,
  ...PROVIDER_PATHS_OFF,
  ...(appsOpen ? [] : APP_PATHS),
];
