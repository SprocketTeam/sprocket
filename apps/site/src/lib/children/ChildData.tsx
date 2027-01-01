import { useNavigate, useRouter } from "@tanstack/react-router";
import { callAccount } from "#lib/account/client.ts";
import { Section } from "#lib/account/Section.tsx";
import { DeleteChild } from "./DeleteChild.tsx";

export function ChildData({ child }: { child: { id: string; username: string } }) {
  const router = useRouter();
  const navigate = useNavigate();

  async function remove() {
    await callAccount("/children/delete", { id: child.id });
    await navigate({ to: "/dashboard/children" });
    await router.invalidate();
  }

  return (
    <Section
      title="Download or delete"
      description="The download is a zip file with everything the account has in Sprocket. Deleting removes all of it. Projects saved on a device stay there."
    >
      <DeleteChild who={{ id: child.id }} username={child.username} onDelete={remove} />
    </Section>
  );
}
