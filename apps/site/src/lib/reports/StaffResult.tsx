import { FieldError } from "@sprocket/ui/chrome/field";
import type { Result } from "./staff.ts";

export const StaffResult = ({ result }: { result: Result }) => (
  <>
    <FieldError className="text-sm">{result.problem}</FieldError>
    {result.note && (
      <p role="status" className="text-sm">
        {result.note}
      </p>
    )}
  </>
);
