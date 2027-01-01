import { FieldError } from "@sprocket/ui/chrome/field";
import { Button } from "@sprocket/ui/chrome/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@sprocket/ui/chrome/dialog";
import { Input } from "@sprocket/ui/chrome/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@sprocket/ui/chrome/select";
import { Textarea } from "@sprocket/ui/chrome/textarea";
import { useRouter } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { LabeledCheckbox } from "#lib/ui/LabeledCheckbox.tsx";
import { LabeledField } from "#lib/ui/LabeledField.tsx";
import { savePickedProject } from "./managePicks.ts";
import { MAX_SUMMARY, SHELVES, type ManagedPick, type PickForm } from "./picks.ts";

/** Adds a project to Explore, or edits `pick`. */
export function PickDialog({ pick }: { pick?: ManagedPick }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button size="lg" variant={pick ? "outline" : "default"} />}>
        {pick ? "Edit" : "Add Project"}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{pick ? `Edit ${pick.name ?? "Pick"}` : "Add Project"}</DialogTitle>
        </DialogHeader>
        <PickFields pick={pick} onSaved={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

function PickFields({ pick, onSaved }: { pick?: ManagedPick; onSaved: () => void }) {
  const router = useRouter();
  const [form, setForm] = useState<PickForm>({
    link: pick?.id ?? "",
    shelf: pick?.shelf ?? "game",
    summary: pick?.summary ?? "",
    featured: pick?.featured ?? false,
  });
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string>();
  const change = (part: Partial<PickForm>) => setForm({ ...form, ...part });

  async function save(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    const result = await savePickedProject({ data: { form, editing: pick?.id } }).catch(() => ({
      problem: "Something went wrong",
    }));
    setProblem(result.problem);
    setSaving(false);
    if (result.problem) return;
    onSaved();
    await router.invalidate();
  }

  return (
    <form className="grid gap-4" onSubmit={(event) => void save(event)}>
      {!pick && (
        <LabeledField label="Link or ID" htmlFor="pick-link">
          <Input
            id="pick-link"
            value={form.link}
            onChange={(event) => change({ link: event.target.value })}
            autoComplete="off"
            required
          />
        </LabeledField>
      )}
      <LabeledField label="Shelf" htmlFor="pick-shelf">
        <Select
          items={[...SHELVES]}
          value={form.shelf}
          onValueChange={(shelf) => shelf && change({ shelf })}
        >
          <SelectTrigger id="pick-shelf" className="w-full text-sm">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {SHELVES.map(({ value, label }) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </LabeledField>
      <LabeledField label="Summary" htmlFor="pick-summary">
        <Textarea
          id="pick-summary"
          value={form.summary}
          onChange={(event) => change({ summary: event.target.value })}
          maxLength={MAX_SUMMARY}
          rows={3}
          required
        />
      </LabeledField>
      <LabeledCheckbox
        label="Feature at the top"
        checked={form.featured}
        onChange={(featured) => change({ featured })}
      />
      <FieldError className="text-sm">{problem}</FieldError>
      <DialogFooter>
        <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
        <Button type="submit" disabled={saving}>
          {pick ? "Save" : "Add"}
        </Button>
      </DialogFooter>
    </form>
  );
}
