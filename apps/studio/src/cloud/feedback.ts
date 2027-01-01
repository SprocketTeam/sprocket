import { createLocalStorage } from "@ui-sdk/core";
import { appVersion, REPORT_REPO } from "../errors/report.ts";
import { openPage } from "../github/client.ts";
import { store } from "../project/store.ts";
import { keysOf } from "../editor/shell/commands.ts";
import { notify } from "../editor/shell/notifications.ts";

const asked = createLocalStorage("sprocket:feedback-asked");

export function sendFeedback() {
  const url = new URL(`https://github.com/${REPORT_REPO}/issues/new`);
  url.searchParams.set("labels", "feedback");
  url.searchParams.set("body", `\n\nSprocket ${appVersion()}`);
  void openPage(url.href).catch(() => {});
}

/** Once in each browser, and not over a lesson. */
export function askForFeedback() {
  if (asked.get() || store.state.owner) return;
  asked.set("1");
  const keys = keysOf("help.feedback");
  notify({
    title: "Sprocket is a work in progress",
    detail: `We'd love your feedback, whatever it is. Send it at any time with ${keys ? `${keys} or ` : ""}Help > Send Feedback.`,
    source: "Sprocket Cloud",
    actions: [{ label: "Send Feedback", run: sendFeedback }],
  });
}
