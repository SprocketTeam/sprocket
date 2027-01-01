import { FieldError } from "@sprocket/ui/chrome/field";
import { RiCheckLine } from "@remixicon/react";
import { Button } from "@sprocket/ui/chrome/button";
import { Input } from "@sprocket/ui/chrome/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@sprocket/ui/chrome/tabs";
import { Textarea } from "@sprocket/ui/chrome/textarea";
import { useEffect, useState } from "react";
import { useSite } from "#lib/site.ts";
import { LabeledField } from "#lib/ui/LabeledField.tsx";
import { authClient } from "../client.ts";
import type { Organization } from "../org.ts";
import { cleanDomain, DOMAIN_PATTERN, providerIdFor } from "../orgStatus.ts";
import { Section } from "../Section.tsx";
import { CopyRow } from "./CopyRow.tsx";

interface Provider {
  providerId: string;
  domain: string;
  organizationId: string | null;
  domainVerified: boolean;
}

interface Connection {
  provider: Provider | null;
  /** What proves the domain, until it's verified. */
  token: string | null;
}

async function readConnection(organizationId: string): Promise<Connection> {
  const { data } = await authClient.sso.providers();
  const list = (data as { providers?: Provider[] } | null)?.providers ?? [];
  const provider = list.find((p) => p.organizationId === organizationId) ?? null;
  if (!provider || provider.domainVerified) return { provider, token: null };
  const { data: verification } = await authClient.sso.requestDomainVerification({
    providerId: provider.providerId,
  });
  return { provider, token: verification?.domainVerificationToken ?? null };
}

// The IdP's sign-in URL from its metadata, preferring the redirect binding.
function signInUrlOf(xml: string): string | null {
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  const services = [...doc.getElementsByTagNameNS("*", "SingleSignOnService")];
  const pick =
    services.find((s) => s.getAttribute("Binding")?.endsWith("HTTP-Redirect")) ?? services[0];
  return pick?.getAttribute("Location") ?? null;
}

export function SingleSignOn({ org }: { org: Organization }) {
  const { origin } = useSite();
  const providerId = providerIdFor(org.slug);
  const base = `${origin}/api/auth/sso/saml2/sp`;
  const entityId = `${base}/metadata?providerId=${encodeURIComponent(providerId)}`;
  const [connection, setConnection] = useState<Connection>();

  const reload = async () => setConnection(await readConnection(org.id));
  useEffect(() => {
    let left = false;
    void readConnection(org.id).then((found) => {
      if (!left) setConnection(found);
    });
    return () => {
      left = true;
    };
  }, [org.id]);

  return (
    <div className="grid gap-8">
      <Section
        title="Your identity provider"
        description="Add Sprocket as a SAML app in Google Workspace, Microsoft Entra ID, Clever, ClassLink or another identity provider, with these values."
      >
        <div className="grid gap-3 rounded-xl bg-card p-4">
          <CopyRow label="ACS URL" value={`${base}/acs/${providerId}`} />
          <CopyRow label="Entity ID" value={entityId} />
          <CopyRow label="Name ID format" value="Email address" />
        </div>
      </Section>
      {connection &&
        (connection.provider ? (
          <Connected provider={connection.provider} token={connection.token} onChange={reload} />
        ) : (
          <Connect org={org} providerId={providerId} entityId={entityId} onChange={reload} />
        ))}
    </div>
  );
}

function Connected({
  provider,
  token,
  onChange,
}: {
  provider: Provider;
  token: string | null;
  onChange: () => Promise<void>;
}) {
  const { providerId, domain } = provider;
  const recordName = `_sprocket-verify-${providerId}`;
  const [checking, setChecking] = useState(false);
  const [problem, setProblem] = useState<string>();

  async function check() {
    setChecking(true);
    setProblem(undefined);
    const { error } = await authClient.sso.verifyDomain({ providerId });
    setChecking(false);
    if (error)
      return setProblem(
        "The record isn't there yet. DNS changes can take a while; try again later.",
      );
    await onChange();
  }

  async function disconnect() {
    await authClient.sso.deleteProvider({ providerId });
    await onChange();
  }

  return (
    <Section
      title="Connected"
      description={`People with @${domain} emails sign in with SAML.`}
      actions={
        <Button
          variant="outline"
          confirm={{
            title: "Disconnect single sign-on?",
            description:
              "People in this organization can't sign in with it until you connect it again.",
            action: "Disconnect",
          }}
          onClick={() => void disconnect()}
        >
          Disconnect…
        </Button>
      }
    >
      {provider.domainVerified ? (
        <p className="flex items-center gap-2 rounded-xl bg-card p-4 text-sm">
          <RiCheckLine className="size-4" />
          {domain} is verified.
        </p>
      ) : (
        <div className="grid gap-3 rounded-xl bg-card p-4">
          <p className="text-sm">
            To prove the organization owns {domain}, add this TXT record to its DNS, then check.
          </p>
          <CopyRow label="Name" value={recordName} />
          {token && <CopyRow label="Value" value={`${recordName}=${token}`} />}
          <FieldError className="text-sm">{problem}</FieldError>
          <div>
            <Button size="lg" variant="outline" disabled={checking} onClick={() => void check()}>
              Check Domain
            </Button>
          </div>
        </div>
      )}
    </Section>
  );
}

function Connect({
  org,
  providerId,
  entityId,
  onChange,
}: {
  org: Organization;
  providerId: string;
  entityId: string;
  onChange: () => Promise<void>;
}) {
  const { origin } = useSite();
  const [mode, setMode] = useState<"metadata" | "manual">("metadata");
  const [metadata, setMetadata] = useState("");
  const [idpEntity, setIdpEntity] = useState("");
  const [ssoUrl, setSsoUrl] = useState("");
  const [cert, setCert] = useState("");
  const [domain, setDomain] = useState(org.domain ?? "");
  const [problem, setProblem] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function connect() {
    setProblem(undefined);
    const cleaned = cleanDomain(domain);
    if (!DOMAIN_PATTERN.test(cleaned))
      return setProblem("Enter the organization's email domain, like example.org.");
    if (mode === "metadata" && !metadata.includes("EntityDescriptor"))
      return setProblem("Paste the identity provider's metadata XML.");
    if (
      mode === "manual" &&
      (!idpEntity.trim() || !ssoUrl.trim().startsWith("https://") || !cert.trim())
    )
      return setProblem("Enter the entity ID, an https sign-in URL and the certificate.");
    const entryPoint = mode === "metadata" ? signInUrlOf(metadata) : ssoUrl.trim();
    if (!entryPoint) return setProblem("The metadata has no sign-in URL.");
    setBusy(true);
    const { error } = await authClient.sso.register({
      providerId,
      issuer: entityId,
      domain: cleaned,
      organizationId: org.id,
      samlConfig: {
        entryPoint,
        ...(mode === "manual" && { cert: cert.trim() }),
        idpMetadata:
          mode === "metadata"
            ? { metadata: metadata.trim() }
            : {
                entityID: idpEntity.trim(),
                cert: cert.trim(),
                singleSignOnService: [
                  {
                    Binding: "urn:oasis:names:tc:SAML:2.0:bindings:HTTP-Redirect",
                    Location: ssoUrl.trim(),
                  },
                ],
              },
        identifierFormat: "urn:oasis:names:tc:SAML:1.1:nameid-format:emailAddress",
        callbackUrl: `${origin}/dashboard/account`,
      },
    });
    setBusy(false);
    if (error) return setProblem(error.message ?? "Couldn't connect it.");
    await onChange();
  }

  return (
    <Section title="Connect">
      <form
        className="grid gap-4 rounded-xl bg-card p-4"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void connect();
        }}
      >
        <LabeledField
          label="Email domain"
          htmlFor="sso-domain"
          description="People with this domain sign in through the identity provider."
        >
          <Input
            id="sso-domain"
            className="h-8 text-sm"
            placeholder="example.org"
            value={domain}
            onChange={(event) => setDomain(event.target.value)}
          />
        </LabeledField>
        <Tabs
          value={mode}
          onValueChange={(value) => setMode(value === "manual" ? "manual" : "metadata")}
          className="gap-4"
        >
          <TabsList>
            <TabsTrigger value="metadata">Metadata XML</TabsTrigger>
            <TabsTrigger value="manual">Enter Manually</TabsTrigger>
          </TabsList>
          <TabsContent value="metadata">
            <LabeledField label="Identity provider metadata" htmlFor="sso-metadata">
              <Textarea
                id="sso-metadata"
                className="field-sizing-fixed h-40 font-mono"
                value={metadata}
                onChange={(event) => setMetadata(event.target.value)}
              />
            </LabeledField>
          </TabsContent>
          <TabsContent value="manual" className="grid gap-4">
            <LabeledField label="Entity ID" htmlFor="sso-entity">
              <Input
                id="sso-entity"
                className="h-8 text-sm"
                value={idpEntity}
                onChange={(event) => setIdpEntity(event.target.value)}
              />
            </LabeledField>
            <LabeledField label="Sign-in URL" htmlFor="sso-url">
              <Input
                id="sso-url"
                className="h-8 text-sm"
                placeholder="https://"
                value={ssoUrl}
                onChange={(event) => setSsoUrl(event.target.value)}
              />
            </LabeledField>
            <LabeledField label="Signing certificate" htmlFor="sso-cert">
              <Textarea
                id="sso-cert"
                className="field-sizing-fixed h-28 font-mono"
                placeholder="-----BEGIN CERTIFICATE-----"
                value={cert}
                onChange={(event) => setCert(event.target.value)}
              />
            </LabeledField>
          </TabsContent>
        </Tabs>
        <FieldError className="text-sm">{problem}</FieldError>
        <div>
          <Button type="submit" size="lg" disabled={busy}>
            Connect
          </Button>
        </div>
      </form>
    </Section>
  );
}
