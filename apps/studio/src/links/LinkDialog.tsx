import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@sprocket/ui/chrome/alert-dialog";
import { PortalContainer } from "@sprocket/ui/lib/portal";
import { PRODUCT } from "@sprocket/course";
import { useKept } from "../ui/useKept.ts";
import { LEAVE_DETAIL, LEAVE_TITLE, REFUSED_DETAILS, REFUSED_TITLES } from "./notice.ts";
import { linkNotice, type LinkNotice } from "./press.ts";

const close = () => linkNotice.set(null);

/** Asks before a link leaves Sprocket, or says why it can't. One for the whole page. */
export function LinkDialog() {
  const open = linkNotice.useValue();
  const notice = useKept(open);
  return (
    <PortalContainer.Provider value={notice?.container}>
      <AlertDialog open={!!open} onOpenChange={(next) => !next && close()}>
        <AlertDialogContent>
          {notice?.kind === "ask" ? <Leave url={notice.url} /> : notice && <Refused {...notice} />}
        </AlertDialogContent>
      </AlertDialog>
    </PortalContainer.Provider>
  );
}

function Leave({ url }: { url: string }) {
  return (
    <>
      <AlertDialogHeader>
        <AlertDialogTitle>{LEAVE_TITLE}</AlertDialogTitle>
        <AlertDialogDescription>{LEAVE_DETAIL}</AlertDialogDescription>
      </AlertDialogHeader>
      {/* Left to right even in a right-to-left address, so its site can't look like another one. */}
      <div dir="ltr" className="grid min-w-0 gap-0.5 rounded-md border bg-muted/50 p-2 text-left">
        <p className="text-sm font-semibold wrap-anywhere">{new URL(url).host}</p>
        <p className="max-h-24 overflow-auto font-mono text-xs wrap-anywhere text-muted-fg">
          {url}
        </p>
      </div>
      <AlertDialogFooter>
        <AlertDialogCancel>Cancel</AlertDialogCancel>
        <AlertDialogAction
          render={<a href={url} target="_blank" rel="noopener noreferrer" />}
          onClick={close}
        >
          Leave {PRODUCT}
        </AlertDialogAction>
      </AlertDialogFooter>
    </>
  );
}

function Refused({ kind }: Pick<Exclude<LinkNotice, { kind: "ask" }>, "kind">) {
  return (
    <>
      <AlertDialogHeader>
        <AlertDialogTitle>{REFUSED_TITLES[kind]}</AlertDialogTitle>
        {REFUSED_DETAILS[kind] && (
          <AlertDialogDescription>{REFUSED_DETAILS[kind]}</AlertDialogDescription>
        )}
      </AlertDialogHeader>
      <AlertDialogFooter>
        <AlertDialogCancel>OK</AlertDialogCancel>
      </AlertDialogFooter>
    </>
  );
}
