import {
  RiApps2Line,
  RiBarChart2Line,
  RiBuildingLine,
  RiCloudLine,
  RiCommunityLine,
  RiCompass3Line,
  RiDashboardLine,
  RiFlagLine,
  RiGraduationCapLine,
  RiHome5Line,
  RiNewspaperLine,
  RiParentLine,
  RiPuzzleLine,
  RiShieldStarLine,
  RiShieldUserLine,
  RiTeamLine,
  RiUserLine,
  type RemixiconComponentType,
} from "@remixicon/react";
import type { LinkProps } from "@tanstack/react-router";
import { may, type StaffAccess, type StaffNeed } from "../staff/permissions.ts";

// The dashboards' pages and settings, for their sidebars and for Search.

export interface Place {
  to: NonNullable<LinkProps["to"]>;
  hash?: string;
  label: string;
  icon: RemixiconComponentType;
  /** Other words for it that someone may search for. */
  keywords?: string[];
}

export interface PlaceGroup {
  label?: string;
  rows: Place[];
}

/** What decides which pages someone has. */
export interface PlacesFor {
  /** Null for an account that can't join a team, follow, or like. */
  notifications: number | null;
  member: boolean;
  organizations: boolean;
  children: boolean;
  apps: boolean;
  /** Has the staff dashboard. */
  staff?: boolean;
}

const STAFF_DASHBOARD: Place = {
  to: "/dashboard/staff",
  label: "Staff Dashboard",
  icon: RiShieldStarLine,
};

export function pagesFor(account: PlacesFor): PlaceGroup[] {
  const social = account.notifications !== null;
  const place = (shown: boolean, row: Place) => (shown ? [row] : []);
  return [
    {
      rows: [
        { to: "/dashboard", label: "Home", icon: RiHome5Line },
        {
          to: "/dashboard/academy",
          label: "Academy",
          icon: RiGraduationCapLine,
          keywords: ["courses", "lessons"],
        },
      ],
    },
    {
      label: "Projects",
      rows: [
        {
          to: "/dashboard/cloud",
          label: "Sprocket Cloud",
          icon: RiCloudLine,
          keywords: ["storage", "projects", "trash"],
        },
        ...place(social || account.member, {
          to: "/dashboard/teams",
          label: "Teams",
          icon: RiTeamLine,
        }),
        ...place(social, {
          to: "/dashboard/activity",
          label: "Activity",
          icon: RiBarChart2Line,
          keywords: ["views", "likes", "history"],
        }),
      ],
    },
    {
      label: "You",
      rows: [
        { to: "/dashboard/account", label: "Account", icon: RiUserLine, keywords: ["settings"] },
        ...place(account.organizations, {
          to: "/dashboard/organizations",
          label: "Organizations",
          icon: RiBuildingLine,
          keywords: ["school", "company"],
        }),
        ...place(account.children, {
          to: "/dashboard/children",
          label: "Children",
          icon: RiParentLine,
          keywords: ["parent", "guardian"],
        }),
        ...place(account.apps, { to: "/dashboard/apps", label: "Apps", icon: RiApps2Line }),
      ],
    },
    ...(account.staff ? [{ rows: [STAFF_DASHBOARD] }] : []),
  ];
}

const setting = (label: string, hash: string, keywords: string[] = []): Place => ({
  to: "/dashboard/account",
  hash,
  label,
  icon: RiUserLine,
  keywords,
});

/** The sections of the Account page, by the `id` that each has there. */
export const settingsFor = (account: PlacesFor): Place[] => [
  setting("Profile", "profile", ["username", "name", "bio", "color", "picture"]),
  setting("Start page", "home", ["home"]),
  setting("Email", "security", ["change", "verify", "sign-in"]),
  setting("Password", "security", ["sign-in"]),
  setting("Sign in with my username", "security"),
  setting("Passkeys", "security", ["fingerprint", "face", "sign-in"]),
  setting("Two-factor authentication", "security", ["2fa", "codes"]),
  setting("Google and GitHub", "security", ["connect", "sign-in"]),
  ...(account.notifications === null
    ? []
    : [
        setting("Online status", "online", ["appear offline"]),
        setting("Blocked people", "blocked"),
      ]),
  setting("Plan", "plan", ["upgrade", "plus", "price"]),
  setting("Where you're signed in", "devices", ["devices", "sessions", "sign out everywhere"]),
  setting("Download my data", "download", ["export"]),
  setting("Delete account", "delete", ["close"]),
];

const STAFF: (Place & { need: StaffNeed })[] = [
  { to: "/dashboard/staff/reports", label: "Reports", icon: RiFlagLine, need: "reports" },
  {
    to: "/dashboard/staff/users",
    label: "Users",
    icon: RiShieldUserLine,
    need: "users",
    keywords: ["bans", "sign-ups", "accounts"],
  },
  {
    to: "/dashboard/staff/organizations",
    label: "Orgs",
    icon: RiCommunityLine,
    need: "elevated",
    keywords: ["organizations"],
  },
  { to: "/dashboard/staff/news", label: "News", icon: RiNewspaperLine, need: "news" },
  {
    to: "/dashboard/staff/extensions",
    label: "Extension Store",
    icon: RiPuzzleLine,
    need: "extensions",
  },
  {
    to: "/dashboard/staff/explore",
    label: "Explore",
    icon: RiCompass3Line,
    need: "elevated",
    keywords: ["picks", "featured"],
  },
  {
    to: "/dashboard/staff/team",
    label: "Staff",
    icon: RiShieldStarLine,
    need: "elevated",
    keywords: ["roles", "permissions", "admins"],
  },
];

/** From the staff dashboard back to their own. */
export const OWN_DASHBOARD: Place = {
  to: "/dashboard",
  label: "Your Dashboard",
  icon: RiDashboardLine,
};

/** Everyone on staff has the first one, which shows only what they may see. */
export const staffPages = (access: StaffAccess): Place[] => [
  { to: "/dashboard/staff", label: "Overview", icon: RiHome5Line },
  ...STAFF.flatMap(({ need, ...row }) => (may(access, need) ? [row] : [])),
];
