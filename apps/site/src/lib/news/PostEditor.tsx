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
import { Badge } from "@sprocket/ui/chrome/badge";
import { Button } from "@sprocket/ui/chrome/button";
import { FieldError } from "@sprocket/ui/chrome/field";
import { Input } from "@sprocket/ui/chrome/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@sprocket/ui/chrome/tabs";
import { Textarea } from "@sprocket/ui/chrome/textarea";
import { Link, useBlocker, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { Page } from "#lib/Page.tsx";
import { PageError } from "#lib/pageError.ts";
import { ButtonLink } from "#lib/ui/ButtonLink.tsx";
import { LabeledField } from "#lib/ui/LabeledField.tsx";
import { deletePostNow, loadPost, savePostNow, unpublishPostNow } from "./managePosts.ts";
import { POST_LIMITS, slugOf, type EditedPost, type PostForm } from "./news.ts";
import { PostArticle } from "./PostArticle.tsx";

const EMPTY: PostForm = { title: "", slug: "", summary: "", body: "" };
const same = (a: PostForm, b: PostForm) =>
  a.title === b.title && a.slug === b.slug && a.summary === b.summary && a.body === b.body;

type Answer = { post?: EditedPost; problem?: string; stale?: boolean };

const failed = (error: unknown): Answer => ({
  problem: error instanceof PageError ? error.message : "Something went wrong",
});

/** Writes a new post, or edits `opened`. */
export function PostEditor({ opened }: { opened?: EditedPost }) {
  const router = useRouter();
  const [saved, setSaved] = useState(opened);
  const [form, setForm] = useState(opened?.form ?? EMPTY);
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState<Answer>({});
  const change = (part: Partial<PostForm>) => setForm((now) => ({ ...now, ...part }));
  const unsaved = !same(form, saved?.form ?? EMPTY);
  const blocker = useBlocker({
    shouldBlockFn: () => unsaved,
    enableBeforeUnload: () => unsaved,
    withResolver: true,
  });

  async function run(ask: () => Promise<Answer>) {
    setBusy(true);
    const result = await ask().catch(failed);
    setAnswer(result);
    setBusy(false);
    // The header's data has the latest news.
    if (!result.problem) void router.invalidate();
    return result;
  }

  async function save(publish: boolean) {
    const sent = form;
    const { post } = await run(() =>
      savePostNow({ data: { id: saved?.id, version: saved?.version, form: sent, publish } }),
    );
    if (!post) return;
    setSaved(post);
    // What someone typed while it saved stays.
    setForm((now) => (same(now, sent) ? post.form : now));
    if (!saved)
      await router.navigate({
        to: "/dashboard/staff/news/$id",
        params: { id: post.id },
        replace: true,
        ignoreBlocker: true,
      });
  }

  async function unpublish({ id, version }: EditedPost) {
    const { post } = await run(() => unpublishPostNow({ data: { id, version } }));
    if (post) setSaved(post);
  }

  async function remove({ id, version }: EditedPost) {
    const { problem } = await run(() => deletePostNow({ data: { id, version } }));
    if (!problem) await router.navigate({ to: "/dashboard/staff/news", ignoreBlocker: true });
  }

  async function openNewer(id: string) {
    const { post } = await run(async () => ({ post: await loadPost({ data: id }) }));
    if (!post) return;
    setSaved(post);
    setForm(post.form);
  }

  return (
    <Page
      narrow
      title={saved ? "Edit Post" : "New Post"}
      back={
        <Link
          to="/dashboard/staff/news"
          className="motion-hover justify-self-start text-sm text-muted-fg hover:text-fg"
        >
          Manage News
        </Link>
      }
      actions={
        <div className="flex flex-wrap items-center gap-2">
          {saved && (
            <Badge variant={saved.published ? "default" : "secondary"}>
              {saved.published ? "Published" : "Draft"}
            </Badge>
          )}
          {saved && (
            <ButtonLink variant="outline" to="/news/$slug" params={{ slug: saved.form.slug }}>
              View
            </ButtonLink>
          )}
          {saved && (
            <Button
              size="lg"
              variant="outline"
              disabled={busy}
              confirm={{
                title: `Delete ${saved.form.title}?`,
                description: "This can't be undone.",
                action: "Delete",
              }}
              onClick={() => void remove(saved)}
            >
              Delete…
            </Button>
          )}
          {saved?.published ? (
            <Button
              size="lg"
              variant="outline"
              disabled={busy}
              onClick={() => void unpublish(saved)}
            >
              Unpublish
            </Button>
          ) : (
            <Button
              size="lg"
              variant="outline"
              disabled={busy}
              disabledWhy={!form.title.trim() ? "Add a title first" : undefined}
              onClick={() => void save(true)}
            >
              Publish
            </Button>
          )}
          <Button
            size="lg"
            disabled={busy}
            disabledWhy={
              !form.title.trim() ? "Add a title first" : !unsaved ? "Nothing changed" : undefined
            }
            onClick={() => void save(false)}
          >
            {saved?.published ? "Save" : "Save Draft"}
          </Button>
        </div>
      }
    >
      {answer.problem && (
        <div className="flex flex-wrap items-center gap-3">
          <FieldError className="text-sm">{answer.problem}</FieldError>
          {answer.stale && saved && (
            <Button
              size="lg"
              variant="outline"
              disabled={busy}
              confirm={
                unsaved
                  ? {
                      title: "Open the newer version?",
                      description: "Your unsaved changes will be lost.",
                      action: "Open",
                    }
                  : undefined
              }
              onClick={() => void openNewer(saved.id)}
            >
              Open Newer Version
            </Button>
          )}
        </div>
      )}
      <Tabs defaultValue="write" className="gap-6">
        <TabsList>
          <TabsTrigger value="write">Write</TabsTrigger>
          <TabsTrigger value="preview">Preview</TabsTrigger>
        </TabsList>
        <TabsContent value="write">
          {/* A new post's page changes once it's saved, and would lose what someone types meanwhile. */}
          <fieldset disabled={busy && !saved} className="grid gap-4">
            <LabeledField label="Title" htmlFor="post-title">
              <Input
                id="post-title"
                value={form.title}
                maxLength={POST_LIMITS.title}
                autoComplete="off"
                onChange={({ target: { value } }) =>
                  setForm((now) => ({
                    ...now,
                    title: value,
                    // It follows the title until someone writes their own.
                    slug: !saved && now.slug === slugOf(now.title) ? slugOf(value) : now.slug,
                  }))
                }
              />
            </LabeledField>
            <LabeledField
              label="Address"
              htmlFor="post-slug"
              description={saved?.date ? "It can't change after a post is published." : undefined}
            >
              <Input
                id="post-slug"
                value={form.slug}
                maxLength={POST_LIMITS.slug}
                autoComplete="off"
                spellCheck={false}
                disabled={!!saved?.date}
                onChange={(event) => change({ slug: event.target.value })}
              />
            </LabeledField>
            <LabeledField label="Summary" htmlFor="post-summary">
              <Textarea
                id="post-summary"
                value={form.summary}
                maxLength={POST_LIMITS.summary}
                rows={2}
                onChange={(event) => change({ summary: event.target.value })}
              />
            </LabeledField>
            <LabeledField label="Post (Markdown)" htmlFor="post-body">
              <Textarea
                id="post-body"
                value={form.body}
                maxLength={POST_LIMITS.body}
                className="min-h-96 font-mono"
                onChange={(event) => change({ body: event.target.value })}
              />
            </LabeledField>
          </fieldset>
        </TabsContent>
        <TabsContent value="preview" className="text-base">
          <article className="grid max-w-2xl gap-8">
            <PostArticle
              title={form.title}
              date={saved?.date ?? null}
              draft={!saved?.published}
              body={form.body}
            />
          </article>
        </TabsContent>
      </Tabs>
      <AlertDialog
        open={blocker.status === "blocked"}
        onOpenChange={(open) => !open && blocker.reset?.()}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Leave without saving?</AlertDialogTitle>
            <AlertDialogDescription>Your unsaved changes will be lost.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={() => blocker.proceed?.()}>
              Leave
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Page>
  );
}
