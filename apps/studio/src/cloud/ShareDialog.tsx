import {
  FULL_SHARE_ACCESS,
  guidelinesUrl,
  licenseOf,
  LICENSES,
  MOST_TAGLINE,
  readShareAccess,
  type License,
  type ShareAccess,
  type ShareAudience,
} from "@sprocket/course";
import {
  RiAlertLine,
  RiCheckLine,
  RiErrorWarningLine,
  RiFileCopyLine,
  RiGlobalLine,
  RiLinksLine,
  RiLoader4Line,
  RiTeamLine,
  type RemixiconComponentType,
} from "@remixicon/react";
import { useEffect, useState, type ReactNode } from "react";
import { Alert, AlertDescription, AlertTitle } from "@sprocket/ui/chrome/alert";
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
import { Button } from "@sprocket/ui/chrome/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogLoading,
  DialogTitle,
} from "@sprocket/ui/chrome/dialog";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@sprocket/ui/chrome/field";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@sprocket/ui/chrome/input-group";
import { RadioGroup, RadioGroupItem } from "@sprocket/ui/chrome/radio-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@sprocket/ui/chrome/select";
import { Switch } from "@sprocket/ui/chrome/switch";
import { Textarea } from "@sprocket/ui/chrome/textarea";
import { accountSite, openSignIn, useAccount, type AccountUser } from "../account/client.ts";
import { describeFreeChat, type FreeChat } from "./chatFound.ts";
import {
  changeShare,
  embedCodeFor,
  linkTo,
  loadShare,
  FreeChatError,
  RudeWordError,
  type OwnShare,
  type ShareChoices,
  shareProject,
  shareRequest,
  type ShareState,
  stopSharing,
} from "./share.ts";
import type { RudeFile } from "./sharedText.ts";
import { store } from "../project/store.ts";
import { copyText } from "../ui/copy.ts";
import { useDone } from "../ui/useDone.ts";
import { reveal } from "../editor/panels/scriptRefs.ts";
import { openRudeFile } from "./rudeFile.ts";
import { closeShare, stopAndShare, stopToShareRequest } from "./openShare.ts";
import { SharePreview } from "./SharePreview.tsx";

const errorOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

export function ShareDialog() {
  const open = shareRequest.useValue();
  const asking = stopToShareRequest.useValue();
  return (
    <>
      <AlertDialog open={asking} onOpenChange={(next) => stopToShareRequest.set(next)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Stop the project to share it?</AlertDialogTitle>
            <AlertDialogDescription>
              Share shows a preview that runs the project from the start.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={stopAndShare}>Stop and Share</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <Dialog open={open} onOpenChange={(next) => !next && closeShare()}>
        <DialogContent size="large" className="gap-0">
          {open && <Sharing />}
        </DialogContent>
      </Dialog>
    </>
  );
}

function whyNot({ blocked, until }: ShareState) {
  if (blocked === "email") return "Verify your email to share a project with a link.";
  if (blocked !== "ban") return "Sharing isn't available for this account.";
  return until
    ? `You can't share projects until ${new Date(until).toLocaleDateString(undefined, { dateStyle: "long" })}.`
    : "You can't share projects anymore.";
}

/** Only an adult's account has a name, and people see it beside the username. */
const whatTheySee = ({ name, username }: Pick<AccountUser, "name" | "username">) =>
  `Whoever plays it sees your ${name ? `name, ${name}, and your ` : ""}username${username ? `, ${username}` : ""}.`;

function Sharing() {
  const account = useAccount();
  const user = account?.user;
  const signedIn = !!user;
  const [state, setState] = useState<ShareState>();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [rude, setRude] = useState<RudeFile>();
  const [updated, markUpdated] = useDone();
  const [chat, setChat] = useState<FreeChat[]>([]);
  // Before the first share, only this dialog knows what they picked.
  const [picked, setPicked] = useState<ShareChoices>({
    audience: "link",
    access: FULL_SHARE_ACCESS,
    listed: true,
    comments: true,
    tagline: "",
    license: "reserved",
  });
  const [typed, setTyped] = useState<string>();
  useEffect(() => {
    if (!signedIn) return;
    let live = true;
    loadShare().then(
      (next) => live && setState(next),
      (error: unknown) => live && setProblem(errorOf(error)),
    );
    return () => {
      live = false;
    };
  }, [signedIn]);

  const act = async (run: () => Promise<ShareState>, done?: () => void) => {
    setBusy(true);
    setProblem("");
    setRude(undefined);
    setChat([]);
    try {
      const next = await run();
      // Only the first answer says whether this account can have comments.
      setState((was) => ({ ...next, comments: was?.comments }));
      done?.();
    } catch (error) {
      if (error instanceof RudeWordError) setRude(error.file);
      else if (error instanceof FreeChatError) setChat(error.chat);
      else setProblem(errorOf(error));
    } finally {
      setBusy(false);
    }
  };

  const share = state?.share;
  const removed = share?.removed !== undefined;
  const canShare = !!state?.allowed && !removed;
  const choices = share
    ? {
        audience: share.audience,
        access: share.access,
        listed: !!share.listed,
        comments: share.comments !== false,
        tagline: share.waitingTagline ?? share.tagline ?? "",
        license: licenseOf(share.license).id,
      }
    : picked;
  const pick = (change: Partial<ShareChoices>) => {
    if (share) void act(() => changeShare(change));
    else setPicked({ ...choices, ...change });
  };
  const tagline = typed ?? choices.tagline;
  const forgetTyped = () => setTyped(undefined);
  if (account === undefined || (signedIn && !state && !problem)) return <DialogLoading />;
  return (
    <>
      <DialogHeader>
        <DialogTitle>Share “{store.state.project.name}”</DialogTitle>
        <DialogDescription>
          {!user
            ? "Sign in to share a project with a link."
            : removed
              ? "Sprocket took this project down, so its link and embeds don't work and it can't be shared again."
              : share?.hidden
                ? "Hidden while we look at reports. Its link and embeds don't work until then."
                : state && !state.allowed
                  ? whyNot(state)
                  : whatTheySee(user)}
        </DialogDescription>
      </DialogHeader>
      <div className="grid min-h-0 grid-rows-[auto_1fr] max-sm:overflow-auto sm:grid-cols-[minmax(0,1fr)_22rem] sm:grid-rows-1">
        <SharePreview />
        <div className="flex min-h-0 flex-col">
          <div className="grid flex-1 content-start gap-6 p-4 sm:overflow-auto">
            {problem && <Problem text={problem} />}
            {rude && <RudeWord file={rude} />}
            {removed && share?.removed && <p className="text-sm">Reason: {share.removed}</p>}
            {canShare && chat.length > 0 && <ChatFound chat={chat} shared={!!share} />}
            {share && !removed && state?.blocked !== "ban" && <Links share={share} />}
            {canShare && (
              <>
                <Tagline
                  value={tagline}
                  share={share ?? undefined}
                  busy={busy}
                  onChange={setTyped}
                  onSave={
                    share && tagline.trim() !== choices.tagline
                      ? () => void act(() => changeShare({ tagline }), forgetTyped)
                      : undefined
                  }
                />
                <Audience
                  audience={choices.audience}
                  busy={busy}
                  onChange={(audience) => pick({ audience })}
                />
                <Access
                  access={choices.access}
                  audience={choices.audience}
                  busy={busy}
                  onChange={(access) => pick({ access })}
                />
                <Licenses
                  license={choices.license}
                  copies={choices.access.copies}
                  busy={busy}
                  onChange={(license) => pick({ license })}
                />
                {(choices.audience === "public" || state.comments !== false) && (
                  <Group title="On Sprocket">
                    {choices.audience === "public" && (
                      <OnProfile
                        listed={choices.listed}
                        busy={busy}
                        onChange={(listed) => pick({ listed })}
                      />
                    )}
                    {state.comments !== false && (
                      <Choice
                        id="share-comments"
                        label="Comments"
                        checked={choices.comments}
                        disabled={busy}
                        onChange={(comments) => pick({ comments })}
                      />
                    )}
                  </Group>
                )}
                <p className="text-muted-fg">
                  What you share must follow the <Guidelines />.
                </p>
              </>
            )}
          </div>
          <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t p-3 max-sm:sticky max-sm:bottom-0 max-sm:bg-popover">
            {share && !removed && (
              <Button
                variant="destructive"
                className="mr-auto"
                disabled={busy}
                confirm={{
                  title: "Stop sharing?",
                  description:
                    "The link and its embeds stop working for everyone, and its comments are deleted. Sharing again makes a new link. Copies that people already opened stay with them.",
                  action: "Stop Sharing",
                }}
                onClick={() => void act(stopSharing)}
              >
                Stop Sharing
              </Button>
            )}
            {!canShare && (
              <Button variant="outline" onClick={closeShare}>
                Close
              </Button>
            )}
            {!user && <Button onClick={() => openSignIn("signIn", "share")}>Sign In</Button>}
            {(state?.blocked === "email" || state?.blocked === "ban") && (
              <Button
                render={
                  <a href={`${accountSite()}/dashboard/account`} target="_blank" rel="noopener" />
                }
              >
                Open Account
              </Button>
            )}
            {canShare && (
              <Button
                disabled={busy}
                onClick={() =>
                  void act(
                    () => shareProject({ ...choices, tagline }),
                    () => {
                      markUpdated();
                      forgetTyped();
                    },
                  )
                }
              >
                {busy ? (
                  <RiLoader4Line data-icon="inline-start" className="animate-spin" />
                ) : (
                  updated && <RiCheckLine data-icon="inline-start" />
                )}
                {!share ? "Share" : updated ? "Updated" : "Update Shared Version"}
              </Button>
            )}
          </div>
        </div>
      </div>
    </>
  );
}

const Guidelines = ({ section, children }: { section?: string; children?: ReactNode }) => (
  <a
    href={`${guidelinesUrl(accountSite())}${section ? `#${section}` : ""}`}
    target="_blank"
    rel="noopener"
    className="underline underline-offset-2 hover:text-fg"
  >
    {children ?? "Community Guidelines"}
  </a>
);

function RudeWord({ file }: { file: RudeFile }) {
  return (
    <Alert variant="destructive">
      <RiErrorWarningLine />
      <AlertDescription className="wrap-anywhere">
        <p>
          <Button
            variant="link"
            className="h-auto p-0 text-left whitespace-normal"
            onClick={() => {
              closeShare();
              openRudeFile(file);
            }}
          >
            {file.name}
          </Button>{" "}
          has an inappropriate word in it. Change it to follow our <Guidelines />, then share the
          project again.
        </p>
        <p>
          <Guidelines section="checks">Learn more or tell us it's a mistake</Guidelines>
        </p>
      </AlertDescription>
    </Alert>
  );
}

function Problem({ text }: { text: string }) {
  return (
    <Alert variant="destructive">
      <RiErrorWarningLine />
      <AlertDescription className="wrap-anywhere">{text}</AlertDescription>
    </Alert>
  );
}

const MOST_SHOWN = 4;

function ChatFound({ chat, shared }: { chat: FreeChat[]; shared: boolean }) {
  return (
    <Alert>
      <RiAlertLine />
      <AlertTitle>
        This project sends text that players type to other players, so it can't be{" "}
        {shared ? "updated" : "shared"}.
      </AlertTitle>
      <AlertDescription>
        <p>
          Send fixed phrases or emotes instead, or show the text only to the player who typed it.
        </p>
        <ul className="grid justify-items-start gap-1">
          {chat.slice(0, MOST_SHOWN).map((found) => (
            <li key={found.blockId}>
              <Button
                variant="link"
                className="h-auto p-0 text-left whitespace-normal"
                onClick={() => {
                  closeShare();
                  reveal(found.scriptId, found.blockId);
                }}
              >
                {describeFreeChat(found)}
              </Button>
            </li>
          ))}
          {chat.length > MOST_SHOWN && <li>And {chat.length - MOST_SHOWN} more</li>}
        </ul>
      </AlertDescription>
    </Alert>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <FieldGroup className="gap-3.5" role="group" aria-label={title}>
      <h3 className="text-sm font-medium">{title}</h3>
      {children}
    </FieldGroup>
  );
}

function Choice({
  id,
  label,
  description,
  checked,
  disabled,
  disabledWhy,
  onChange,
}: {
  id: string;
  label: string;
  description?: ReactNode;
  checked: boolean;
  disabled: boolean;
  disabledWhy?: string;
  onChange: (on: boolean) => void;
}) {
  return (
    <Field orientation="horizontal">
      <FieldContent>
        <FieldLabel htmlFor={id}>{label}</FieldLabel>
        {description && <FieldDescription>{description}</FieldDescription>}
      </FieldContent>
      <Switch
        id={id}
        checked={checked}
        disabled={disabled}
        disabledWhy={disabledWhy}
        onCheckedChange={onChange}
      />
    </Field>
  );
}

function Tagline({
  value,
  share,
  busy,
  onChange,
  onSave,
}: {
  value: string;
  share?: OwnShare;
  busy: boolean;
  onChange: (typed: string) => void;
  /** Only while it's different from what's saved. */
  onSave?: () => void;
}) {
  return (
    <Field>
      <FieldLabel htmlFor="share-tagline" className="text-sm font-medium">
        Tagline
      </FieldLabel>
      <Textarea
        id="share-tagline"
        value={value}
        maxLength={MOST_TAGLINE}
        disabled={busy}
        onChange={(event) => onChange(event.target.value)}
      />
      {share?.waitingTagline && (
        <FieldDescription>
          Waiting for review.{" "}
          {share.tagline ? `Visitors see “${share.tagline}”.` : "Visitors don't see it yet."}
        </FieldDescription>
      )}
      {share?.taglineRefused && (
        <FieldDescription>Your last tagline wasn't allowed.</FieldDescription>
      )}
      {onSave && (
        <Button
          variant="outline"
          size="sm"
          className="justify-self-start"
          disabled={busy}
          onClick={onSave}
        >
          Save Tagline
        </Button>
      )}
    </Field>
  );
}

const LICENSE_ITEMS = LICENSES.map(({ id, name }) => ({ value: id, label: name }));

function Licenses({
  license,
  copies,
  busy,
  onChange,
}: {
  license: License;
  copies: boolean;
  busy: boolean;
  onChange: (license: License) => void;
}) {
  const { id, allows, url } = licenseOf(license);
  return (
    <Field>
      <FieldLabel htmlFor="share-license" className="text-sm font-medium">
        License
      </FieldLabel>
      <Select
        items={LICENSE_ITEMS}
        value={license}
        disabled={busy}
        onValueChange={(next) => next && onChange(next)}
      >
        <SelectTrigger id="share-license" className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {LICENSE_ITEMS.map(({ value, label }) => (
            <SelectItem key={value} value={value}>
              {label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <FieldDescription>
        {allows}.{id === "reserved" && copies && " People can still make a copy for themselves."}{" "}
        {url && (
          <a href={url} target="_blank" rel="noopener">
            Read the license
          </a>
        )}
      </FieldDescription>
    </Field>
  );
}

const CHOICES: { key: keyof ShareAccess; label: string }[] = [
  { key: "blocks", label: "See the blocks and code" },
  { key: "copies", label: "Make a copy to remix" },
  { key: "embeds", label: "Embed it on other sites" },
];

const AUDIENCES: { id: ShareAudience; label: string; who: string; icon: RemixiconComponentType }[] =
  [
    {
      id: "members",
      label: "Sprocket users",
      who: "People who sign in and have the link",
      icon: RiTeamLine,
    },
    { id: "link", label: "Unlisted", who: "Anyone with the link", icon: RiLinksLine },
    { id: "public", label: "Public", who: "Everyone. It can be on Explore", icon: RiGlobalLine },
  ];

function Audience({
  audience,
  busy,
  onChange,
}: {
  audience: ShareAudience;
  busy: boolean;
  onChange: (next: ShareAudience) => void;
}) {
  return (
    <div className="grid gap-2.5">
      <h3 id="share-audience" className="text-sm font-medium">
        Who can open it
      </h3>
      <RadioGroup
        aria-labelledby="share-audience"
        value={audience}
        disabled={busy}
        onValueChange={(next) => onChange(next as ShareAudience)}
        className="gap-1.5"
      >
        {AUDIENCES.map(({ id, label, who, icon: Icon }) => (
          <FieldLabel
            key={id}
            htmlFor={`share-${id}`}
            className="flex w-full items-center gap-3 rounded-lg border px-3 py-2 has-data-checked:border-ring has-data-checked:bg-accent/60"
          >
            <Icon className="size-4 shrink-0 text-muted-fg" aria-hidden />
            <span className="grid flex-1">
              {label}
              <span className="font-normal text-muted-fg">{who}</span>
            </span>
            <RadioGroupItem id={`share-${id}`} value={id} />
          </FieldLabel>
        ))}
      </RadioGroup>
    </div>
  );
}

function Access({
  access,
  audience,
  busy,
  onChange,
}: {
  access: ShareAccess;
  audience: ShareAudience;
  busy: boolean;
  onChange: (next: ShareAccess) => void;
}) {
  return (
    <Group title="They can">
      {CHOICES.map(({ key, label }) => (
        <Choice
          key={key}
          id={`share-${key}`}
          label={label}
          checked={access[key] && !(key === "embeds" && audience === "members")}
          disabled={busy}
          disabledWhy={
            key === "copies" && !access.blocks
              ? "A copy shows the blocks and code"
              : key === "embeds" && audience === "members"
                ? "Other sites can't tell who is signed in to Sprocket"
                : undefined
          }
          onChange={(on) => onChange(readShareAccess({ ...access, [key]: on }))}
        />
      ))}
    </Group>
  );
}

/** The account has a switch for all projects, which is off at first and wins over this one. */
function OnProfile({
  listed,
  busy,
  onChange,
}: {
  listed: boolean;
  busy: boolean;
  onChange: (listed: boolean) => void;
}) {
  const account = useAccount();
  const off = account?.profileProjects === false;
  const settings = (
    <a href={`${accountSite()}/dashboard/account#profile`} target="_blank" rel="noopener">
      Change it in Account
    </a>
  );
  return (
    <Choice
      id="share-listed"
      label="Show on My Profile"
      checked={listed && !off}
      disabled={busy || off}
      description={
        off ? (
          <>Your profile doesn't show projects. {settings}</>
        ) : (
          listed &&
          account?.profile === false && (
            <>Your profile is hidden, so only you see it there. {settings}</>
          )
        )
      }
      onChange={onChange}
    />
  );
}

function Links({ share }: { share: OwnShare }) {
  const link = linkTo(share);
  const [failed, setFailed] = useState(false);
  return (
    <div className="grid gap-3">
      <Field>
        <FieldLabel htmlFor="share-link" className="text-sm font-medium">
          Link
        </FieldLabel>
        <InputGroup>
          <InputGroupInput
            id="share-link"
            readOnly
            value={link}
            onFocus={(e) => e.currentTarget.select()}
          />
          <InputGroupAddon align="inline-end">
            <Copy text={link} label="Copy Link" onFail={setFailed} Button={IconButton} icon />
          </InputGroupAddon>
        </InputGroup>
      </Field>
      {share.access.embeds && share.audience !== "members" && (
        <Copy
          text={embedCodeFor(share)}
          label="Copy Embed Code"
          onFail={setFailed}
          Button={OutlineButton}
        />
      )}
      {failed && (
        <Problem text="Your browser didn't let Sprocket copy. Select the link and copy it yourself." />
      )}
      <p className="text-muted-fg">
        Visitors get the version from{" "}
        {new Date(share.updatedAt).toLocaleString(undefined, {
          dateStyle: "medium",
          timeStyle: "short",
        })}
        .
      </p>
      {share.waitingName && (
        <p>
          The name “{share.waitingName}” is waiting for review. Visitors see “{share.name}”.
        </p>
      )}
      {share.nameRefused && <p>The project's name wasn't allowed. Visitors see “{share.name}”.</p>}
    </div>
  );
}

interface CopyButtonProps {
  onClick: () => void;
  children: ReactNode;
}

const IconButton = (props: CopyButtonProps) => <InputGroupButton size="icon-sm" {...props} />;

const OutlineButton = (props: CopyButtonProps) => (
  <Button variant="outline" size="sm" className="justify-self-start" {...props} />
);

/** Turns into a tick once it's copied. */
function Copy({
  text,
  label,
  onFail,
  icon = false,
  Button: Shown,
}: {
  text: string;
  label: string;
  onFail: (failed: boolean) => void;
  /** Only the icon, with the label for screen readers. */
  icon?: boolean;
  Button: (props: CopyButtonProps) => ReactNode;
}) {
  const [copied, mark] = useDone();
  return (
    <Shown
      onClick={() =>
        void copyText(text).then((worked) => {
          onFail(!worked);
          if (worked) mark();
        })
      }
    >
      {copied ? (
        <RiCheckLine data-icon="inline-start" className="text-success" />
      ) : (
        <RiFileCopyLine data-icon="inline-start" />
      )}
      <span aria-live="polite" className={icon ? "sr-only" : undefined}>
        {copied ? "Copied" : label}
      </span>
    </Shown>
  );
}
