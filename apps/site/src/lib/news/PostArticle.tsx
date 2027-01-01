import { Badge } from "@sprocket/ui/chrome/badge";
import { renderPost } from "./markdown.ts";
import { newsDate } from "./news.ts";

/** A post as everyone sees it, and the editor's preview. */
export function PostArticle({
  title,
  date,
  draft,
  body,
}: {
  title: string;
  date: string | null;
  draft: boolean;
  body: string;
}) {
  return (
    <>
      <header className="grid gap-3">
        <h1 className="font-heading text-4xl font-semibold tracking-tight text-balance wrap-anywhere">
          {title}
        </h1>
        <div className="flex items-center gap-3">
          {date && (
            <time dateTime={date} className="text-sm text-muted-fg">
              {newsDate(date, "long")}
            </time>
          )}
          {draft && <Badge variant="secondary">Draft</Badge>}
        </div>
      </header>
      <div className="grid gap-4 leading-relaxed text-pretty wrap-anywhere [&_:not(pre)>code]:rounded [&_:not(pre)>code]:bg-muted [&_:not(pre)>code]:px-1 [&_a]:underline [&_a]:underline-offset-2 [&_blockquote]:border-l-2 [&_blockquote]:pl-4 [&_blockquote]:text-muted-fg [&_code]:font-mono [&_code]:text-sm [&_h2]:mt-4 [&_h2]:font-heading [&_h2]:text-xl [&_h2]:font-semibold [&_h3]:mt-2 [&_h3]:font-heading [&_h3]:font-semibold [&_img]:rounded-xl [&_ol]:list-decimal [&_ol]:pl-5 [&_pre]:overflow-x-auto [&_pre]:rounded-lg [&_pre]:bg-muted [&_pre]:p-4 [&_table]:block [&_table]:overflow-x-auto [&_td]:border [&_td]:px-3 [&_td]:py-1.5 [&_th]:border [&_th]:px-3 [&_th]:py-1.5 [&_ul]:list-disc [&_ul]:pl-5">
        {renderPost(body)}
      </div>
    </>
  );
}
