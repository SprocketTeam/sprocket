import type { OrgStatus } from "@sprocket/course";
import { Badge } from "@sprocket/ui/chrome/badge";
import { STATUS_TEXT } from "#lib/account/orgStatus.ts";

export const OrgStatusBadge = ({ status }: { status: OrgStatus }) =>
  status === "approved" ? null : <Badge variant="outline">{STATUS_TEXT[status]}</Badge>;
