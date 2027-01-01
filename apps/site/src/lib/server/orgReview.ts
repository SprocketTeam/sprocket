import type { OrgStatus } from "@sprocket/course";

export interface OrgDecision {
  id: string;
  status: OrgStatus;
}

/** What a reviewer's form asks for, or what's wrong with it. Approving needs the consent check (ADR 0049). */
export function readDecision(form: FormData): OrgDecision | { error: string } {
  const id = form.get("id");
  const action = form.get("action");
  if (typeof id !== "string" || !id) return { error: "Missing organization." };
  if (action === "suspend") return { id, status: "suspended" };
  if (action !== "approve") return { error: "Pick Approve or Suspend." };
  if (form.get("consent") !== "yes")
    return { error: "Confirm that the organization has consent for members under 13." };
  return { id, status: "approved" };
}
