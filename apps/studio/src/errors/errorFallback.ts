import { reportNames } from "./protect.ts";
import { appVersion, buildReport } from "./report.ts";
import type { Caught } from "./ErrorFallback.tsx";

export function makeReport(caught: Caught) {
  return buildReport({
    error: caught.error,
    componentStack: caught.componentStack,
    where: caught.where,
    route: location.pathname,
    userAgent: navigator.userAgent,
    time: new Date(caught.time),
    version: appVersion(),
    redact: reportNames(),
  });
}
