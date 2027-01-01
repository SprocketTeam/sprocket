/** What an organization can do with an account that it made (ADR 0109). Someone's own account that joined one has `JoinNotice`. */
export function MadeNotice({ organization }: { organization: string }) {
  return (
    <div className="grid gap-2 text-sm">
      <p>
        {organization} made this account and manages it. It can see and manage everything in it,
        which includes:
      </p>
      <ul className="grid list-disc gap-1 pl-5">
        <li>Your username, email, and when you're online</li>
        <li>Your projects, also ones you deleted or didn't share</li>
        <li>Your lesson progress, and your work in lessons</li>
        <li>Your settings, how you sign in, and how long you have the account</li>
      </ul>
      <p>
        Your password is scrambled, so nobody can read it. Don't keep anything here that you don't
        want {organization} to see. For private projects, use a personal account.
      </p>
    </div>
  );
}
