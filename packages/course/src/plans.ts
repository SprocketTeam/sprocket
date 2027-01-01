/** What an account can do (ADR 0049). A person's plan is on their user; an organization's is on it. */
export type PlanId = "free" | "plus" | "organization";

/** Something a plan includes. Paid content and AI are personal; the `org.` ones need an organization. */
export type Feature =
  | "academy.extra"
  | "ai.help"
  | "ai.review"
  | "org.sso"
  | "org.roles"
  | "org.solutions";

export const FEATURE_NAMES: Record<Feature, string> = {
  "academy.extra": "Extra Academy courses",
  "ai.help": "AI help in Sprocket Studio",
  "ai.review": "AI code review",
  "org.sso": "Single sign-on with SAML",
  "org.roles": "Owner, admin, and instructor roles",
  "org.solutions": "Lesson solutions for instructors",
};

/** Sprocket Cloud has no project count, so many small projects fit (ADR 0049). */
export interface PlanLimits {
  storageMb: number;
  /** For each team its owner has, counting the owner. Null for no limit (ADR 0106). */
  teamPeople: number | null;
  teamProjects: number | null;
}

export interface Plan {
  id: PlanId;
  name: string;
  /** Shown as written; `null` until it's for sale. */
  price: string | null;
  summary: string;
  /** Shown on the plan's card before its features. */
  highlights: string[];
  features: Feature[];
  limits: PlanLimits;
  /** Whether anyone can be on it yet. */
  available: boolean;
}

const PERSONAL: Feature[] = ["academy.extra", "ai.help", "ai.review"];

export const PLANS: Record<PlanId, Plan> = {
  free: {
    id: "free",
    name: "Free",
    price: "$0",
    summary: "Sprocket Studio and every course in Academy.",
    highlights: [
      "Blocks and TypeScript",
      "Every Academy course",
      "Unlimited projects",
      "100 MB in Sprocket Cloud",
      "Teams of up to 15 people, with 5 projects each",
    ],
    features: [],
    limits: { storageMb: 100, teamPeople: 15, teamProjects: 5 },
    available: true,
  },
  plus: {
    id: "plus",
    name: "Plus",
    price: null,
    summary: "More of the course, AI help and more room in Sprocket Cloud.",
    highlights: [
      "Everything in Free",
      "5 GB in Sprocket Cloud",
      "Any number of people and projects in your teams",
    ],
    features: PERSONAL,
    limits: { storageMb: 5000, teamPeople: null, teamProjects: null },
    available: false,
  },
  organization: {
    id: "organization",
    name: "Organizations",
    price: null,
    summary: "Sprocket for a school, a club, or a company.",
    highlights: ["Everything in Plus for every member"],
    features: [...PERSONAL, "org.sso", "org.roles", "org.solutions"],
    limits: { storageMb: 5000, teamPeople: null, teamProjects: null },
    available: true,
  },
};

export const PLAN_IDS = Object.keys(PLANS) as PlanId[];

export function planOf(id: string | null | undefined): Plan {
  return PLANS[id as PlanId] ?? PLANS.free;
}

export function planIncludes(plan: Plan, feature: Feature): boolean {
  return plan.features.includes(feature);
}

/** What an organization's plan gives a member. Lesson solutions are for the people who teach. */
export function orgFeatures(plan: Plan, role: string): Feature[] {
  // Better Auth joins several roles with commas.
  const teaches = role.split(",").some((r) => r === "owner" || r === "admin" || r === "instructor");
  return plan.features.filter((feature) => teaches || feature !== "org.solutions");
}

/** The first plan that has a feature, to say where to get it. */
export function planWith(feature: Feature): Plan {
  return PLAN_IDS.map((id) => PLANS[id]).find((plan) => plan.features.includes(feature))!;
}

/** An organization's member roles, most access first. Better Auth calls a plain member `member`. */
export const ORG_ROLES = ["owner", "admin", "instructor", "member"] as const;
export type OrgRole = (typeof ORG_ROLES)[number];

export const ORG_ROLE_NAMES: Record<OrgRole, string> = {
  owner: "Owner",
  admin: "Admin",
  instructor: "Instructor",
  member: "Member",
};

/** A new organization waits for review before its members get its plan or sign in with it (ADR 0049). */
export type OrgStatus = "pending" | "approved" | "suspended";
