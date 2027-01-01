import { ReportDialog } from "#lib/reports/ReportDialog.tsx";
import { reportComment } from "./commentActions.ts";

export function ReportComment({
  id,
  reported,
  onReported,
}: {
  id: string;
  reported: boolean;
  onReported: () => void;
}) {
  return (
    <ReportDialog
      title="Report Comment"
      description="The person who wrote it won't know who reported it."
      reported={reported}
      report={(reason) => reportComment({ data: { id, reason } })}
      onReported={onReported}
    />
  );
}
