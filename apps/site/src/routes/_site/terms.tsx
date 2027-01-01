import { createFileRoute, Link } from "@tanstack/react-router";
import { DOMAIN } from "@sprocket/course";
import { pageHead } from "#lib/head.ts";
import { Legal, type LegalSection } from "#lib/legal/Legal.tsx";
import { Mail } from "#lib/legal/Mail.tsx";

export const Route = createFileRoute("/_site/terms")({
  head: () => pageHead("Terms of Use"),
  component: Terms,
});

const SUMMARY = [
  "Sprocket is free. You can use Sprocket Studio without an account, but you need one to take the course. Accounts are for people 13 and older.",
  "What you make is yours. We only store it so Sprocket can work.",
  "Be safe and kind: no bullying, no sharing personal information, no breaking things. What you share follows the Community Guidelines.",
  "Keep copies of important work you make with our tools. Sprocket comes with no guarantees.",
];

const INTRO = (
  <p>
    Sprocket is a free place to learn real software engineering, in blocks or code. These terms
    explain what you can expect from us, and what we ask of you to keep Sprocket safe for everyone,
    especially students.
  </p>
);

const SECTIONS: LegalSection[] = [
  {
    id: "agreement",
    title: "Agreeing to these terms",
    body: (
      <>
        <p>
          These terms apply when you use the Sprocket website at {DOMAIN}, the editor at studio.
          {DOMAIN} (“Sprocket Studio” or “Studio”), or the desktop app. All are referred to as
          “Sprocket”. By using Sprocket, you agree to them and to our{" "}
          <Link to="/privacy">Privacy Policy</Link>. If you don't agree, please don't use Sprocket.
        </p>
        <p>
          If you're under 18, read these terms with a parent, guardian or teacher, and make sure
          they're okay with you using Sprocket.
        </p>
      </>
    ),
  },
  {
    id: "who",
    title: "Who can use Sprocket",
    body: (
      <ul>
        <li>Anyone can use Sprocket Studio without an account.</li>
        <li>You need to sign in to an account to take the course. It saves your progress.</li>
        <li>
          You must be 13 or older to create an account, and you need to answer the age check
          honestly.
        </li>
        <li>An account is for one person. Don't share it or use someone else's.</li>
      </ul>
    ),
  },
  {
    id: "people",
    title: "Students, parents, and teachers",
    body: (
      <ul>
        <li>
          <strong>Students.</strong> Follow your school's rules when you use Sprocket for class, and
          turn in work that you did yourself.
        </li>
        <li>
          <strong>Parents and guardians.</strong> If your child is under 18, you're responsible for
          deciding whether they can use Sprocket. You can ask us about your child's account at{" "}
          <Mail to="privacy" />.
        </li>
        <li>
          <strong>Teachers.</strong> Before you ask students to make accounts, get any permission
          that your school or the law requires. Students can use Sprocket Studio without accounts,
          but they need them to take the course.
        </li>
      </ul>
    ),
  },
  {
    id: "your-work",
    title: "Your work belongs to you",
    short:
      "You own what you make. We store it for you, and show it only to people you share it with.",
    body: (
      <>
        <p>
          You own the projects you make in Sprocket. We don't claim any rights to them. When you
          save a project to your account, you let us store it and show it to you so Sprocket can
          work. If you later choose to share a project, you also let us show it to the people you
          share it with. You can stop sharing or delete it at any time. If you allow copies, people
          who make a copy of a project you shared can keep and change that copy for themselves.
        </p>
        <p>
          Each shared project has a license, which its page shows. It says what else people may do,
          such as sharing or publishing what they made from it. Unless you pick another one, you
          keep all rights, and they have to ask you first. If you change the license or stop
          sharing, people who already got the project under a more open license can go on using that
          version under it.
        </p>
        <p>
          Only use images, sounds and other material you made yourself or have permission to use.
        </p>
        <p>
          If someone shared your work without permission, press Report on the project's page, choose
          “It uses someone else's work without permission”, and tell us where the original is. You
          can also write to <Mail to="support" />.
        </p>
      </>
    ),
  },
  {
    id: "open-source",
    title: "Sprocket is open source",
    body: (
      <p>
        Sprocket's source code is available under the MIT License, which lets you use, copy and
        change it. That license covers the code itself. These terms cover using the Sprocket service
        that we run.
      </p>
    ),
  },
  {
    id: "conduct",
    title: "Be safe and kind",
    body: (
      <>
        <p>Sprocket is a learning space for young people. When you use it, don't:</p>
        <ul>
          <li>
            make or spread anything hateful, violent, sexual, or that bullies or threatens anyone
          </li>
          <li>
            share anyone's personal information, such as their full name, address, phone number or
            school, including your own
          </li>
          <li>pretend to be someone else</li>
          <li>
            attack Sprocket or get around its permissions (see{" "}
            <a href="#security">Hacking and security problems</a>)
          </li>
          <li>use Sprocket to spread malware or spam, or for anything illegal</li>
        </ul>
        <p>
          What you share or write where other people can see it must also follow our{" "}
          <Link to="/guidelines">Community Guidelines</Link>, which don't allow swearing or other
          obscene content. Rude words are fine in projects that you keep to yourself, also in
          Sprocket Cloud. To publish a project like that, export it and host it somewhere else.
        </p>
        <p>
          If a shared project breaks these rules, press Report on its page. We can take it down,
          which also stops its embeds, and its maker can't share it again. If something else on
          Sprocket worries you, tell a trusted adult and contact us at <Mail to="support" />.
        </p>
      </>
    ),
  },
  {
    id: "security",
    title: "Hacking and security problems",
    short:
      "Don't attack Sprocket or get around its permissions. If you find a way to, tell us privately.",
    body: (
      <>
        <p>When you use the Sprocket service, don't:</p>
        <ul>
          <li>break into accounts, or read, change, or delete data that isn't yours</li>
          <li>
            get into parts of Sprocket that we don't publish, such as our servers, staff tools, and
            the answers to lessons
          </li>
          <li>
            change Sprocket's code or requests to get around permissions, plans, age limits, bans,
            or other limits of the service
          </li>
          <li>overload the service, or stop it from working for other people</li>
        </ul>
        <p>
          You can still read, change, and share the open source code, and run a version of your own.
          The MIT License allows that, and these terms don't take it away. They're about the service
          that we run and other people's data in it.
        </p>
        <p>
          If you find a problem that makes any of this possible, report it to <Mail to="security" />
          , or with Report a vulnerability on the Security tab of our GitHub repository. Say what
          someone could do with it, and how to make it happen. Test only with your own accounts and
          projects, or with a copy on your own computer. Give us time to fix it before you write
          about it in public.
        </p>
      </>
    ),
  },
  {
    id: "extensions",
    title: "Extensions and other people's content",
    body: (
      <p>
        Extensions can add blocks, lessons and tools made by other people. They run in a sandbox and
        can only do what you allow, but we don't review or control every extension. Read what an
        extension asks for before you allow it, and only install ones you trust. The same goes for
        project files from other people.
      </p>
    ),
  },
  {
    id: "account",
    title: "Your account",
    body: (
      <>
        <p>
          Keep your password private, and tell us right away if you think someone else is using your
          account. You can delete your account whenever you like.
        </p>
        <p>
          If an account breaks these terms, we may suspend or remove it. When it's safe to, we'll
          tell you why and give you a chance to download your projects first.
        </p>
      </>
    ),
  },
  {
    id: "service",
    title: "Changes to Sprocket",
    body: (
      <p>
        Sprocket is free of charge to use. We're always improving it, so features may change, move
        or be removed. If we ever plan to shut down the service or a feature that holds your work,
        we'll give at least 30 days' notice so you can download what you've made. Projects saved on
        your device stay yours no matter what.
      </p>
    ),
  },
  {
    id: "disclaimer",
    title: "No guarantees",
    body: (
      <p>
        We work hard to keep Sprocket running well, but it's provided “as is”, without warranties of
        any kind. We can't promise it will always be available or free of bugs, so keep copies of
        work that matters to you (File › Save puts a copy on your computer).
      </p>
    ),
  },
  {
    id: "liability",
    title: "Limits on liability",
    body: (
      <p>
        To the extent the law allows, the people who build and run Sprocket aren't responsible for
        indirect losses, or for losses caused by things outside our reasonable control, such as lost
        work, outages, or other people's extensions and files. Nothing in these terms limits rights
        you have that the law doesn't allow us to limit.
      </p>
    ),
  },
  {
    id: "changes",
    title: "Changes to these terms",
    body: (
      <p>
        If we change these terms, we'll update the date at the top. For important changes, we'll
        post a notice on the site at least 30 days before they take effect and email account
        holders. If you keep using Sprocket after that, the new terms apply.
      </p>
    ),
  },
  {
    id: "contact",
    title: "Contact us",
    body: (
      <p>
        Questions about these terms: <Mail to="support" />.
      </p>
    ),
  },
];

function Terms() {
  return <Legal title="Terms of Use" intro={INTRO} summary={SUMMARY} sections={SECTIONS} />;
}
