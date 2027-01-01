import { createFileRoute, Link } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { pageHead } from "#lib/head.ts";
import { YOUNGER } from "#lib/legal/guidelinesYounger.tsx";
import { Legal, type LegalSection } from "#lib/legal/Legal.tsx";
import { Mail } from "#lib/legal/Mail.tsx";
import { readerOf, type Reader } from "#lib/legal/overview.ts";
import { getRequest, keepPrivate } from "#lib/server/page.ts";
import { sessionOf } from "#lib/server/session.ts";
import { Choices } from "#lib/ui/Choices.tsx";

const load = createServerFn().handler(async () => {
  keepPrivate();
  return readerOf((await sessionOf(getRequest()).catch(() => null))?.user.ageGroup);
});

export const Route = createFileRoute("/_site/guidelines")({
  validateSearch: (search: { for?: Reader }): { for?: Reader } =>
    search.for === "younger" || search.for === "older" ? { for: search.for } : {},
  loader: () => load(),
  head: () => pageHead("Community Guidelines"),
  component: Guidelines,
});

const SUMMARY = [
  "They cover what other people can see: shared projects, Explore, profiles, comments, and names.",
  "No swearing, slurs, or other obscene content in anything you share.",
  "Projects you keep to yourself (or in Sprocket Cloud) aren't subject to these guidelines.",
  "Press Report when you see something that breaks them.",
];

const INTRO = (
  <p>
    Sprocket is a place where people of any age, gender, and background can create, learn, and
    explore. These rules keep our platform safe and welcoming for everyone and ensure that shared
    projects are appropriate and respectful. Thank you for helping maintain a positive environment.
  </p>
);

const SECTIONS: LegalSection[] = [
  {
    id: "where",
    title: "Where they apply",
    body: (
      <>
        <p>They apply to everything on Sprocket that someone other than you can see:</p>
        <ul>
          <li>projects you share with a link, on your profile, or on another site's page</li>
          <li>projects on Explore</li>
          <li>your username, picture, and bio</li>
          <li>comments, and names in multiplayer rooms</li>
        </ul>
        <p>
          A shared project means all of it: its name, what it shows and plays, and its blocks and
          code, which people can open.
        </p>
      </>
    ),
  },
  {
    id: "kind",
    title: "Be kind",
    body: (
      <ul>
        <li>Say what you'd say to someone in your class, with a teacher in the room.</li>
        <li>Give constructive feedback about the project, not the person who made it.</li>
        <li>
          Don't bully, threaten, or insult anyone (even in jest), and don't make a project about a
          real person to make fun of them.
        </li>
        <li>
          Nothing hateful about someone's race, religion, disability, gender, sexuality, or where
          they're from.
        </li>
      </ul>
    ),
  },
  {
    id: "language",
    title: "Keep it clean",
    short: "What you share can't have swearing, slurs, or anything obscene.",
    body: (
      <>
        <ul>
          <li>No swearing or slurs, also when they're disguised with symbols or spaces.</li>
          <li>No sexual content, in words, pictures, or sounds. This has no exceptions.</li>
          <li>
            Cartoon violence is fine. Gore isn't: no realistic blood, injuries, torture, or cruelty,
            and nothing that shows or encourages suicide, self-harm, or real violence.
          </li>
          <li>Nothing that promotes drugs, alcohol, vaping, or gambling with real money.</li>
        </ul>
        <p>
          Scary experiences are permitted. Be respectful: include a content warning to explain the
          nature of the content as soon as a user launches your project.
        </p>
      </>
    ),
  },
  {
    id: "safe",
    title: "Stay safe",
    body: (
      <>
        <ul>
          <li>
            Don't share your own or anyone else's full name, address, phone number, school, or
            private messages.
          </li>
          <li>Don't ask people for passwords, for money, or to talk somewhere else.</li>
          <li>Don't pretend to be someone else, or Sprocket.</li>
          <li>Don't share anything made to damage a computer, trick people, or break Sprocket.</li>
        </ul>
        <p>
          If you notice anyone attempting to violate these rules, please report it immediately using
          the "Report" feature or by emailing <Mail to="support" />.
        </p>
      </>
    ),
  },
  {
    id: "hacking",
    title: "No hacking",
    body: (
      <>
        <ul>
          <li>Don't attack Sprocket, or try to get into anyone else's account or projects.</li>
          <li>
            Don't try to get into the parts of Sprocket that we don't publish, or change its code to
            get around permissions, limits, or bans.
          </li>
          <li>Don't show or tell other people how to do these things.</li>
        </ul>
        <p>
          If you find a bug that makes this possible, report it privately to <Mail to="security" />.
          Don't use it, and don't write about it in public until we've fixed it. Sprocket is open
          source, so you can still change the code and run a version of your own. Our{" "}
          <Link to="/terms" hash="security">
            Terms of Use
          </Link>{" "}
          say more.
        </p>
      </>
    ),
  },
  {
    id: "credit",
    title: "Give credit",
    body: (
      <p>
        Remixing is welcome if the creator allows it. Say whose project you started from, and use
        pictures, music, and code that you made or have permission to use.
      </p>
    ),
  },
  {
    id: "elsewhere",
    title: "Projects that don't fit here",
    body: (
      <>
        <p>
          Sprocket Studio doesn't check what you make for yourself, and neither does saving to
          Sprocket Cloud, which only you can open. If a project has swearing or other content that
          these guidelines don't allow, you can export it and host it on a site of your own. That
          site's rules apply there, and it can't use a Sprocket link or embed.
        </p>
        <p>
          Our <Link to="/terms">Terms of Use</Link> still apply to everything you store with us. We
          never allow anything illegal.
        </p>
      </>
    ),
  },
  {
    id: "checks",
    title: "What we check, and what happens",
    body: (
      <>
        <p>
          When you share or update a project, Sprocket looks for inappropriate content. If it finds
          one, it shows you where, and the project isn't shared until you change it. Nothing happens
          to your account. It can't read pictures or hear sounds, and it makes mistakes. If our
          automated system blocks something harmless, try slightly changing it. If it's really
          important, email <Mail to="support" /> at any time.
        </p>
        <p>
          Press <strong>Report</strong> on a project, a comment, or a profile that breaks these
          rules. Nobody finds out that it was you. Our team can then:
        </p>
        <ul>
          <li>hide it or take it down</li>
          <li>stop its maker from sharing for a week</li>
          <li>ban the account, if it happens again or is serious</li>
        </ul>
        <p>
          Think we made a mistake? Ask us to look again by writing to <Mail to="support" />. If
          someone is in danger, don't wait—call your local emergency number immediately.
        </p>
      </>
    ),
  },
];

const OLDER = { intro: INTRO, summary: SUMMARY, sections: SECTIONS };

const READERS: { id: Reader; name: string }[] = [
  { id: "younger", name: "Under 18" },
  { id: "older", name: "18 and Older" },
];

function Guidelines() {
  const mine = Route.useLoaderData();
  const reader = Route.useSearch().for ?? mine;
  const navigate = Route.useNavigate();
  return (
    <Legal title="Community Guidelines" {...(reader === "older" ? OLDER : YOUNGER)}>
      <div className="grid justify-items-start gap-2 text-sm">
        <Choices
          label="Written for"
          options={READERS}
          picked={reader}
          onPick={(picked) =>
            void navigate({ search: { for: picked }, replace: true, resetScroll: false })
          }
        />
        <p className="text-muted-fg">Both have the same rules, in different words.</p>
      </div>
    </Legal>
  );
}
