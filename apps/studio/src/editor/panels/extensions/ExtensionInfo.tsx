import { docsPageUrl } from "@sprocket/course";
import { RiExternalLinkLine } from "@remixicon/react";
import { trustOf, type Extension, type ExtensionDependency } from "@sprocket/lang";
import { formatSize } from "../../../project/assets.ts";
import { OutsideLink } from "../../../links/OutsideLink.tsx";
import { dependencyHere, type CatalogEntry } from "../../../extensions/installed.ts";
import { openDependency } from "../../../extensions/manage.ts";
import { PublisherName } from "../../../extensions/PublisherName.tsx";
import { time } from "./time.ts";

const TRUST = {
  "built-in": "Built-in",
  trusted: "Approved by Sprocket Team",
  unverified: "Untrusted",
};

const PLATFORMS = { web: "Web", desktop: "Desktop" };

const isWeb = (url: string) => /^https?:\/\//i.test(url);

export function ExtensionInfo({ entry }: { entry: CatalogEntry }) {
  const { extension, source } = entry;
  return (
    <aside className="grid content-start gap-4 text-xs" aria-label="Information">
      <section className="grid gap-2">
        <h2 className="text-sm font-semibold">Information</h2>
        <dl className="grid grid-cols-[minmax(0,7rem)_minmax(0,1fr)] gap-x-3 gap-y-1.5 @2xl/ext:grid-cols-1 @2xl/ext:gap-y-2">
          <Row term="Identifier">
            <code className="break-all">{extension.id}</code>
          </Row>
          <Row term="Version">{extension.version}</Row>
          <Row term="Publisher">
            <PublisherName extension={extension} source={source} />
          </Row>
          <Row term="Trust">{TRUST[trustOf(extension)]}</Row>
          <Row term="Runs">
            {extension.builtIn || entry.unsandboxed ? "Unsandboxed" : "Sandboxed"}
          </Row>
          {source && (
            <Row term="Installed from">
              {isWeb(source.url) ? (
                <OutsideLink address={source.url} className="link break-all">
                  {source.url}
                </OutsideLink>
              ) : (
                <span className="break-all">{source.url}</span>
              )}
            </Row>
          )}
          {source?.size !== undefined && <Row term="Size">{formatSize(source.size)}</Row>}
          {source?.installedAt && <Row term="Installed">{time(source.installedAt)}</Row>}
          {source?.updatedAt && <Row term="Updated">{time(source.updatedAt)}</Row>}
          {extension.dependencies && (
            <Row term="Dependencies">
              <ul className="grid gap-1">
                {extension.dependencies.map((dependency) => (
                  <Dependency key={dependency.id} extension={extension} dependency={dependency} />
                ))}
              </ul>
            </Row>
          )}
          {extension.platforms && (
            <Row term="Available on">{extension.platforms.map((p) => PLATFORMS[p]).join(", ")}</Row>
          )}
          {extension.hosts && (
            <Row term="Network">
              <ul className="grid">
                {extension.hosts.map((host) => (
                  <li key={host} className="break-all">
                    <code>{host}</code>
                  </li>
                ))}
              </ul>
            </Row>
          )}
          {extension.blocks.length > 0 && extension.module && (
            <Row term="Code imports from">
              <code className="break-all">{extension.module}</code>
            </Row>
          )}
          {source?.sha256 && (
            <Row term="SHA-256">
              <code className="font-mono text-[11px] break-all text-muted-fg">{source.sha256}</code>
            </Row>
          )}
        </dl>
      </section>
      <section className="grid gap-1.5">
        <h2 className="text-sm font-semibold">Resources</h2>
        {extension.repository && (
          <OutsideLink
            address={extension.repository}
            className="link inline-flex items-center gap-1"
          >
            Repository <RiExternalLinkLine className="size-3.5" />
          </OutsideLink>
        )}
        <a
          href={docsPageUrl("extensions")}
          target="_blank"
          rel="noopener noreferrer"
          className="link inline-flex items-center gap-1"
        >
          Extension docs <RiExternalLinkLine className="size-3.5" />
        </a>
      </section>
    </aside>
  );
}

function Dependency({
  extension,
  dependency,
}: {
  extension: Extension;
  dependency: ExtensionDependency;
}) {
  const here = dependencyHere(dependency);
  const name = here?.name ?? dependency.id;
  const notes = [dependency.version, dependency.optional && "optional", !here && "not installed"];
  return (
    <li className="wrap-break-word">
      {here || dependency.source ? (
        <button
          type="button"
          className="link text-left break-all"
          onClick={() => void openDependency(extension, dependency)}
        >
          {name}
        </button>
      ) : (
        <span className="break-all">{name}</span>
      )}{" "}
      <span className="text-muted-fg">({notes.filter(Boolean).join(", ")})</span>
    </li>
  );
}

function Row({ term, children }: { term: string; children: React.ReactNode }) {
  return (
    <div className="contents @2xl/ext:grid @2xl/ext:gap-0.5">
      <dt className="text-muted-fg">{term}</dt>
      <dd className="min-w-0">{children}</dd>
    </div>
  );
}
