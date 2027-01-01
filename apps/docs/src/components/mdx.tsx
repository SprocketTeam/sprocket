import { Accordion, Accordions } from "fumadocs-ui/components/accordion";
import { File, Files, Folder } from "fumadocs-ui/components/files";
import { ImageZoom } from "fumadocs-ui/components/image-zoom";
import { Step, Steps } from "fumadocs-ui/components/steps";
import { Tab, Tabs } from "fumadocs-ui/components/tabs";
import defaultMdxComponents from "fumadocs-ui/mdx";
import type { MDXComponents } from "mdx/types";
import { SignedIn, SignedOut, YourCloud, YourOrganizations, YourPlan } from "./account.tsx";
import { Kbd } from "./kbd.tsx";
import { PermissionTable } from "./permissions.tsx";
import { Planned } from "./planned.tsx";
import { Playground } from "./playground.tsx";
import { Preview } from "./preview.tsx";
import { TypeTable } from "./type-table.tsx";

export function getMDXComponents(components?: MDXComponents) {
  return {
    ...defaultMdxComponents,
    img: (props) => <ImageZoom {...(props as React.ComponentProps<typeof ImageZoom>)} />,
    Accordion,
    Accordions,
    File,
    Files,
    Folder,
    Kbd,
    PermissionTable,
    Planned,
    Playground,
    Preview,
    SignedIn,
    SignedOut,
    Step,
    Steps,
    Tab,
    Tabs,
    TypeTable,
    YourCloud,
    YourOrganizations,
    YourPlan,
    ...components,
  } satisfies MDXComponents;
}

export const useMDXComponents = getMDXComponents;

declare global {
  type MDXProvidedComponents = ReturnType<typeof getMDXComponents>;
}
