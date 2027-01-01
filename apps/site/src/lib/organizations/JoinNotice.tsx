import type { ReactNode } from "react";
import { GRACE_DAYS } from "./managed.ts";

/** What someone agrees to when they join with an account of their own. Change `JOIN_NOTICE` when this says something new. */
export function JoinNotice({
  member,
  onDomain,
}: {
  /** Only this role is hidden from people outside the organization. */
  member: boolean;
  /** Their email is on the organization's domain. */
  onDomain: boolean;
}) {
  return (
    <div className="grid gap-3 text-sm">
      <Part title="What you get">
        <li>Extra Academy courses, and 5 GB in Sprocket Cloud</li>
        <li>Teams that its instructors make</li>
      </Part>
      <Part title="What the organization can do">
        <li>Admins and instructors see your name or username, and your email</li>
        <li>Admins see when you're online, and can end your time in the organization</li>
        <li>
          Instructors and admins can put you in teams, and open the projects in teams they're in
        </li>
        {onDomain && <li>It can sign you in to this account with its own system</li>}
      </Part>
      <Part title="What it can't do">
        <li>Open your own projects, or see your lesson progress, settings, or password</li>
        <li>Delete this account, or keep it when you leave</li>
      </Part>
      {member && (
        <Part title="What changes while you're a member">
          <li>Your projects and lesson progress stay in your account</li>
          <li>Links to projects you shared stop working, and your profile is hidden</li>
          <li>You can't follow people, like projects, or comment</li>
          <li>
            You can't use teams outside the organization. Teams you own go on for the other people
            in them
          </li>
        </Part>
      )}
      <Part title="How you get it back">
        <li>Leave on your Account page at any time. Nobody has to approve it</li>
        <li>
          The account is yours alone again at once, with everything in it
          {member && ", and your links work again"}
        </li>
        <li>You keep the extra courses for {GRACE_DAYS} days, and then your own plan's</li>
        <li>
          If you have more in Sprocket Cloud than your own plan holds, it stays, and you can't add
          to it
        </li>
      </Part>
    </div>
  );
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="grid gap-1">
      <h2 className="font-medium">{title}</h2>
      <ul className="grid list-disc gap-1 pl-5 text-muted-fg">{children}</ul>
    </div>
  );
}
