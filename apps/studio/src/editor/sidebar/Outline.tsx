import {
  descriptionOf,
  describeType,
  modifiersOf,
  printType,
  type ClassDecl,
  type FunctionDecl,
  type Program,
} from "@sprocket/lang";
import { cn } from "@sprocket/ui/lib/utils";
import { Fragment } from "react";
import { classTop } from "../../blocks/classes.ts";
import { literalText } from "../../blocks/formatValue.ts";
import { functionLabel } from "../../blocks/completion.ts";
import { eventLabel } from "../../blocks/eventLabel.ts";
import { RiAddLine, RiFileAddLine } from "@remixicon/react";
import { Button } from "@sprocket/ui/chrome/button";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@sprocket/ui/chrome/context-menu";
import { Empty, EmptyDescription } from "@sprocket/ui/chrome/empty";
import {
  SidebarGroupAction,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@sprocket/ui/chrome/sidebar";
import { findScript, locateNode, scriptsOn } from "../../project/model.ts";
import { store, useStudio } from "../../project/store.ts";
import { createVariable } from "../canvas/createVariable.ts";
import { openScript, showBlock } from "../shell/dock/dock.ts";
import { copyText } from "../../ui/copy.ts";
import { Hint, PointerHint } from "../../ui/Hint.tsx";
import { newId } from "../../id";
import { RowList, RowListItem } from "@sprocket/ui/chrome/row-list";

export function Outline() {
  const project = useStudio((s) => s.project);
  const selectedId = useStudio((s) => s.selectedId);
  const activeScript = useStudio((s) => s.activeScript);
  const analyses = useStudio((s) => s.analyses);
  const standIn = findScript(project, activeScript ?? "");
  const node =
    locateNode(project, selectedId)?.node ??
    (standIn?.node.id === selectedId ? standIn.node : undefined);
  if (!node) return null;
  const scripts = scriptsOn(project, node);
  const current = scripts.find((s) => s.id === activeScript) ?? scripts[0];
  if (!current) {
    return (
      <Empty className="gap-2 p-3">
        <EmptyDescription>
          <span className="font-mono">{node.name}</span> has no scripts.
        </EmptyDescription>
        <Button
          size="xs"
          variant="outline"
          onClick={() => {
            const id = store.addScript(node.id);
            if (id) openScript(id);
          }}
        >
          <RiFileAddLine /> Add a script
        </Button>
      </Empty>
    );
  }
  const script: Program = current.program;
  const app = project.type === "app";
  const inferred = analyses[current.id]?.checked.types;
  const jump = (blockId: string) => {
    showBlock(current.id, blockId);
  };
  const edit = (kind: "variable" | "record" | "storage", name?: string) =>
    store.openDialog({ kind, scriptId: current.id, name });

  return (
    <RowList aria-label="Outline" className="grid grid-cols-[minmax(0,1fr)] gap-1 pb-2">
      {scripts.length > 1 && (
        <p className="truncate px-3 pt-1 font-mono text-[11px] text-muted-fg">{current.name}.ts</p>
      )}
      <Group title="Events">
        {script.scripts.map((s) => {
          const label = eventLabel(s.event, app);
          return (
            <Item
              key={s.id}
              id={s.id}
              category="event"
              name={label}
              description={descriptionOf(s.body)}
              tip={
                <Tip
                  code={label}
                  title={
                    descriptionOf(s.body) ?? "Event handler: blocks that run when this happens."
                  }
                />
              }
              onClick={() => jump(s.id)}
            />
          );
        })}
      </Group>
      <Group
        title="Functions"
        onAdd={() => {
          openScript(current.id);
          store.makeFunction(current.id);
        }}
        addLabel="Create function"
      >
        {script.functions.map((f) => (
          <Item
            key={f.id}
            id={f.id}
            category="function"
            name={functionLabel(f)}
            detail={f.returns.kind === "void" ? undefined : describeType(f.returns)}
            description={descriptionOf(f.body)}
            tip={
              <Tip
                code={<Signature fn={f} />}
                description={descriptionOf(f.body)}
                title={
                  f.returns.kind === "void"
                    ? "Function. Returns nothing."
                    : `Function. Returns ${describeType(f.returns)}.`
                }
                // detail="Reveal in editor"
              />
            }
            onClick={() => jump(f.id)}
          />
        ))}
      </Group>
      <Group title="Variables" onAdd={() => createVariable(current.id)} addLabel="Create variable">
        {script.globals.map((g) => {
          const initial = literalText(g.value);
          const type = g.type ?? inferred?.get(g.value.id);
          return (
            <Item
              key={g.id}
              id={g.id}
              category="variable"
              name={g.name}
              suffix={initial && ` = ${initial}`}
              detail={type && describeType(type)}
              tip={
                <Tip
                  code={
                    <Declared modifiers="let" name={g.name} rest={initial && ` = ${initial}`} />
                  }
                />
              }
              openLabel="Edit…"
              onClick={() => edit("variable", g.name)}
            />
          );
        })}
      </Group>
      {script.classes?.length ? (
        <Group title="Classes" onAdd={() => addClass(current.id, script)} addLabel="Create class">
          {script.classes.flatMap((c) => [
            <Item
              key={c.id}
              id={c.id}
              category="function"
              prefix="class"
              name={c.name}
              detail={c.extends && `extends ${c.extends}`}
              tip={
                <Tip
                  code={
                    <Declared
                      modifiers="class"
                      name={c.name}
                      rest={c.extends && ` extends ${c.extends}`}
                    />
                  }
                />
              }
              onClick={() => jump(c.id)}
            />,
            ...c.members.map((m) => (
              <MemberItem key={m.id} member={m} onClick={() => jump(m.id)} />
            )),
          ])}
        </Group>
      ) : null}
      <Group title="Storage" onAdd={() => edit("storage")} addLabel="Create storage…">
        {(script.stores ?? []).map((s) => (
          <Item
            key={s.id}
            id={s.id}
            category="variable"
            name={s.name}
            detail={describeType(s.value)}
            tip={<Tip code={s.name} title="Storage" />}
            openLabel="Edit…"
            onClick={() => edit("storage", s.name)}
          />
        ))}
      </Group>
      <Group title="Record types" onAdd={() => edit("record")} addLabel="Create record type…">
        {script.records.map((r) => (
          <Item
            key={r.id}
            id={r.id}
            category="list"
            name={r.name}
            detail={r.fields.map((f) => f.name).join(", ")}
            tip={
              <Tip
                code={`${r.name} { ${r.fields.map((f) => `${f.name}: ${printType(f.type)}`).join(", ")} }`}
                title="Record type"
                // detail="Click to edit its fields"
              />
            }
            openLabel="Edit…"
            onClick={() => edit("record", r.name)}
          />
        ))}
      </Group>
    </RowList>
  );
}

function addClass(scriptId: string, program: Program) {
  const name = String(classTop(program).block!.fields!.NAME);
  const decl: ClassDecl = { id: newId(), name, members: [] };
  store.rewriteScript(scriptId, { ...program, classes: [...(program.classes ?? []), decl] });
  store.reveal(scriptId, decl.id);
}

function MemberItem({
  member,
  onClick,
}: {
  member: ClassDecl["members"][number];
  onClick: () => void;
}) {
  if (member.kind === "constructor")
    return (
      <Item
        id={member.id}
        indent
        category="function"
        name="constructor"
        detail={member.params.map((p) => p.name).join(", ")}
        tip={
          <Tip
            code={
              <Declared
                name="constructor"
                rest={`(${member.params.map((p) => p.name).join(", ")})`}
              />
            }
          />
        }
        onClick={onClick}
      />
    );
  const modifiers = modifiersOf(member);
  const type = member.kind === "field" ? member.type : member.returns;
  const description = member.kind === "method" ? descriptionOf(member.body) : undefined;
  return (
    <Item
      id={member.id}
      indent
      category={member.kind === "field" ? "variable" : "function"}
      prefix={modifiers}
      name={member.kind === "field" ? member.name : functionLabel(member)}
      detail={type.kind === "void" ? undefined : describeType(type)}
      description={description}
      tip={
        <Tip
          description={description}
          code={
            <Declared
              modifiers={modifiers}
              name={member.name}
              rest={
                member.kind === "method"
                  ? `(${member.params.map((p) => `${p.name}: ${printType(p.type)}`).join(", ")})`
                  : undefined
              }
            />
          }
        />
      }
      onClick={onClick}
    />
  );
}

function Declared({ modifiers, name, rest }: { modifiers?: string; name: string; rest?: string }) {
  return (
    <>
      {modifiers && <span className="text-muted-fg">{modifiers} </span>}
      <span className="font-semibold">{name}</span>
      {rest}
    </>
  );
}

function Group({
  title,
  onAdd,
  addLabel,
  children,
}: {
  title: string;
  onAdd?: () => void;
  addLabel?: string;
  children: React.ReactNode[];
}) {
  return (
    <div className="relative">
      <div className="flex h-6 min-w-0 items-center pr-9 pl-3 text-[11px] text-muted-fg">
        <span className="min-w-0 truncate">{title}</span>
      </div>
      {onAdd && (
        <Hint label={addLabel}>
          <SidebarGroupAction aria-label={addLabel} onClick={onAdd} className="top-0.5 shrink-0">
            <RiAddLine />
          </SidebarGroupAction>
        </Hint>
      )}
      <SidebarMenu className="px-1">
        {children.length ? (
          children
        ) : (
          <li className="px-2 text-[11px] text-muted-fg/60">None yet</li>
        )}
      </SidebarMenu>
    </div>
  );
}

function Signature({ fn }: { fn: FunctionDecl }) {
  return (
    <>
      <span className="font-semibold">{fn.name}</span>(
      {fn.params.map((p, i) => (
        <Fragment key={i}>
          {i > 0 && ", "}
          <span className="font-semibold">
            {p.name}
            {p.default !== undefined && "?"}
          </span>
          : {printType(p.type)}
        </Fragment>
      ))}
      ): {printType(fn.returns)}
    </>
  );
}

function Tip({
  code,
  title,
  description,
  detail,
}: {
  code?: React.ReactNode;
  title?: string;
  description?: string;
  detail?: string;
}) {
  return (
    <span className="grid gap-1">
      {code && (
        <code className="font-mono wrap-anywhere">
          {typeof code === "string" ? <span className="font-semibold">{code}</span> : code}
        </code>
      )}
      {description && <span className="whitespace-pre-line">{description}</span>}
      {title && <span className={description ? "opacity-70" : undefined}>{title}</span>}
      {detail && <span className="opacity-70">{detail}</span>}
    </span>
  );
}

function Item({
  id,
  category,
  prefix,
  name,
  suffix,
  detail,
  description,
  tip,
  indent,
  openLabel = "Show in Script",
  onClick,
}: {
  id: string;
  category: string;
  prefix?: string;
  name: string;
  suffix?: string;
  detail?: string;
  description?: string;
  tip: React.ReactNode;
  indent?: boolean;
  openLabel?: string;
  onClick: () => void;
}) {
  return (
    <ContextMenu>
      <ContextMenuTrigger render={<SidebarMenuItem />}>
        <PointerHint label={tip} className="max-w-80 flex-col items-start">
          <RowListItem
            value={id}
            label={name}
            render={<SidebarMenuButton size="sm" />}
            onClick={onClick}
            className={indent ? "gap-2 pl-6 text-xs" : "gap-2 text-xs"}
          >
            <span
              aria-hidden
              className="size-2.5 shrink-0 rounded-full"
              style={{ background: `var(--block-${category})` }}
            />
            <span className="min-w-0 flex-1 truncate font-mono">
              {prefix && <span className="text-muted-fg">{prefix} </span>}
              {name}
              {suffix && <span className="text-muted-fg">{suffix}</span>}
            </span>
            {detail && (
              <span className="max-w-[50%] min-w-0 shrink truncate pl-2 text-[11px] text-muted-fg">
                {detail}
              </span>
            )}
          </RowListItem>
        </PointerHint>
        {description && (
          <p
            className={cn(
              "-mt-0.5 truncate pr-2 pb-0.5 text-[11px] text-muted-fg",
              indent ? "pl-10.5" : "pl-6.5",
            )}
          >
            {description}
          </p>
        )}
      </ContextMenuTrigger>
      <ContextMenuContent>
        <ContextMenuItem onClick={onClick}>{openLabel}</ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem onClick={() => copyText(name)}>Copy Name</ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
}
