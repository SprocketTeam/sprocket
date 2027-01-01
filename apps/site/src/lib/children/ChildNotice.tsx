/** What a parent agrees to. Change `NOTICE_VERSION` in `childAccounts.ts` when this says something new. */
export function ChildNotice() {
  return (
    <>
      <p className="font-medium">What we keep</p>
      <ul className="grid list-disc gap-1 pl-5 text-muted-fg">
        <li>Their username, and a password that we can't read</li>
        <li>The month they turn 18, which also tells us their age</li>
        <li>Your email address, to manage the account</li>
        <li>Their lesson progress, and projects and settings saved to Sprocket Cloud</li>
      </ul>
      <p className="font-medium">What you can see</p>
      <p className="text-muted-fg">
        Their projects in Sprocket Cloud, their lessons, and where the account is signed in. For
        that, use a Sprocket account of yours with this same email. Your child's Account page says
        that you can see these.
      </p>
      <p className="font-medium">What nobody else sees</p>
      <p className="text-muted-fg">
        We don't show any of this to other people, sell it, or use it for ads. This account can't
        share projects, have a public profile, or join multiplayer rooms. Companies that run our
        servers and send our email handle it for us.
      </p>
    </>
  );
}
