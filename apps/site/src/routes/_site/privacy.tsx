import { createFileRoute, Link } from "@tanstack/react-router";
import { DOMAIN } from "@sprocket/course";
import { pageHead } from "#lib/head.ts";
import { Legal, type LegalSection } from "#lib/legal/Legal.tsx";
import { Mail } from "#lib/legal/Mail.tsx";

export const Route = createFileRoute("/_site/privacy")({
  head: () => pageHead("Privacy Policy"),
  component: Privacy,
});

const SUMMARY = [
  "You can use Sprocket Studio without an account. If that's the case, nothing about you is sent to us, and your projects stay on your device.",
  "You need an account to take the course. Otherwise accounts are optional, and they're only for people 13 and older. We ask for the least we can: a username, an email, and a way to sign in. We ask for a name (a nickname is fine) only from people 18 and older.",
  "No ads, no selling data, no tracking or analytics, and no training AI on your projects.",
  "Your projects are private until you share one with a link. The link shows your username, never your name or email.",
  "You can download or delete your account and everything stored with it at any time.",
];

const INTRO = (
  <p>
    Sprocket is a place to learn real software engineering, used by many students. We collect as
    little as we can, keep your work on your own device, and never sell what we do collect.
  </p>
);

const SECTIONS: LegalSection[] = [
  {
    id: "scope",
    title: "What this policy covers",
    body: (
      <p>
        This policy covers the Sprocket website at {DOMAIN}, the editor at studio.{DOMAIN} (the
        “Sprocket Studio” or “Studio”), and the Sprocket desktop app (together, “Sprocket”). It
        explains what information Sprocket handles, why, and the choices you have. When we say “we”
        or “us”, we mean the people who build and run Sprocket.
      </p>
    ),
  },
  {
    id: "without-account",
    title: "Using Sprocket without an account",
    body: (
      <>
        <p>
          You can use Sprocket Studio without signing up. When you do, we don't collect personal
          information about you. The course needs an account.
        </p>
        <ul>
          <li>
            <strong>Your work stays on your device.</strong> Projects, their version history (the
            Timeline), your Backpack, and settings are saved in your browser's built-in storage, or
            in the desktop app's data folder. They aren't sent to us.
          </li>
          <li>
            <strong>Preference cookies.</strong> Sprocket keeps a few small cookies, such as your
            theme and layout, so the page looks right the moment it opens. They stay in your browser
            and aren't used to track you.
          </li>
          <li>
            <strong>Delivering the pages.</strong> Our hosting provider, Cloudflare, receives basic
            technical information with every request (such as your IP address and browser type) so
            it can deliver the site and protect it from abuse. We don't use it to identify or
            profile you.
          </li>
          <li>
            <strong>Who made an extension.</strong> For an extension installed from a public web
            address, the Studio asks our server who published it. It sends only the extension's
            address, and we don't keep who asked.
          </li>
          <li>
            <strong>Error reports are your choice.</strong> If something breaks, Sprocket can
            prepare a report for you to post on GitHub. Nothing is sent unless you choose to submit
            it, and you can read and edit it first.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: "with-account",
    title: "Information we collect with an account",
    body: (
      <>
        <p>
          You need an account only for the course and other features that use our server. If you
          create one, we collect only what it needs to work:
        </p>
        <ul>
          <li>
            <strong>Email address.</strong> It lets you sign in and lets us reach you about your
            account. Our staff can see it, and so can an organization that you join or that manages
            your account. Other people can't. If there's no room for new accounts, you can leave
            your email on a waiting list. We delete it when you sign up, or about two weeks after we
            invite you.
          </li>
          <li>
            <strong>Changing your email.</strong> You can do this on your Account page, unless an
            organization made your account. We send a link to the new address, and nothing changes
            until you open it. Then we send a notice to the old address. If you don't open the link,
            we delete the new address within about two days.
          </li>
          <li>
            <strong>Name, if you're 18 or older.</strong> It can be a nickname. If you're under 18,
            we don't ask for one, and your account shows your username instead.
          </li>
          <li>
            <strong>Username.</strong> Other players can see it in games, and any project you open
            can read it. Don't use your real name. You can change it on your Account page.
          </li>
          <li>
            <strong>Profile page.</strong> It shows your username, the color and bio you pick, the
            month you joined, and any shared projects you choose to show. If you're 18 or older, you
            can also choose to show your name there, and then it's on your extensions too. You can
            hide the page on your Account page. If you're under 18, it's hidden until you show it,
            and it has no name or bio. Accounts from an organization don't have one.
          </li>
          <li>
            <strong>Password.</strong> We store it only in a scrambled, one-way form (a hash), so
            nobody, including us, can read it.
          </li>
          <li>
            <strong>Passkeys and two-factor authentication.</strong> If you add a passkey, we keep
            its public key and the name you give it. Your fingerprint or face never leaves your
            device. If you turn on two-factor authentication, we keep an encrypted copy of the
            secret that your authenticator app uses and of your backup codes.
          </li>
          <li>
            <strong>Google or GitHub sign-in.</strong> If you choose one of these, we receive your
            name, email address and profile picture from that service (if you're under 18, we don't
            keep the name or picture), and a sign-in token that we use only to sign you in. Signing
            in doesn't let us read your email, files, or repositories.
          </li>
          <li>
            <strong>Sign-in sessions.</strong> For each device you're signed in on, we keep when the
            session started and expires and your browser type, so you stay signed in and can sign
            out everywhere. We've turned off recording IP addresses with sessions.
          </li>
          <li>
            <strong>Projects you save to your account.</strong> When you choose to keep a project in
            the cloud, we store that project so you can open it on your other devices. We also store
            the values of cloud variables in the projects you play while signed in.
          </li>
          <li>
            <strong>Course progress.</strong> We keep which lessons you started and finished, how
            many times you checked your work and whether it passed, and your latest answers to
            questions, with their dates. When you check your work, your lesson project goes to our
            server, which runs the checks and doesn't keep a copy.
          </li>
          <li>
            <strong>Projects you share.</strong> When you share a project, we store a copy of the
            version you shared, with the tagline and license you pick, until you stop sharing it.
          </li>
          <li>
            <strong>Text that other people can see.</strong> A filter checks the bios, comments, and
            project names and taglines you make public. Then a safety model that Cloudflare runs for
            us reads the text, without your name or username. If the model isn't sure or doesn't
            answer, our staff read it before anyone else can.
          </li>
          <li>
            <strong>Following, likes, and comments.</strong> We keep who you follow or block, the
            projects you like, the comments you write, and your notifications, with their dates.
            Other people can see who you follow, who follows you, and your comments. Only you can
            see which projects you like, but the project's maker gets a notification with your
            username.
          </li>
          <li>
            <strong>Projects you open.</strong> When you open a shared project while signed in, we
            keep it in a history that only you can see for a year after you last opened it, unless
            you remove it or turn the history off on your Activity page.
          </li>
          <li>
            <strong>Time last seen.</strong> We use it to show an indicator dot to your friends
            (people you follow who follow you back) and to the admins of your organization (if
            applicable). We keep only the latest time. You can appear offline on your Account page,
            unless your organization turns that off.
          </li>
          <li>
            <strong>Extensions you submit.</strong> When you submit an extension for review, we keep
            its name, its web addresses, what you wrote about it, and our answer. Only you and our
            staff can see them there.
          </li>
          <li>
            <strong>GitHub repositories you connect.</strong> Connecting GitHub in Source Control is
            optional and separate from signing in. You choose which repositories Sprocket can use.
            We keep your GitHub username and an encrypted access token. Your files pass through our
            server when you push or pull, and we don't keep a copy. Disconnecting deletes the token.
          </li>
        </ul>
        <h3>The age check</h3>
        <p>
          Before an account is created, Sprocket asks for the month and year you were born. We use
          the answer to check that you're 13 or older and whether you're 18. If you're 18 or older,
          we don't store it. If you're from 13 to 17, your account keeps the month you turn 18,
          because some limits depend on your age. We delete it when those limits end. An encrypted
          cookie remembers the answer for up to one day.
        </p>
      </>
    ),
  },
  {
    id: "not-collected",
    title: "What we don't collect",
    body: (
      <>
        <p>Sprocket never asks you for:</p>
        <ul>
          <li>your exact birthday, home address, or phone number</li>
          <li>your location</li>
          <li>your contacts</li>
          <li>your fingerprint, face, or voice</li>
          <li>information about your health</li>
          <li>
            grades or other school records (an organization that manages your account may give us
            some, see <a href="#organizations">Organizations and managed accounts</a>)
          </li>
          <li>a card number, unless you buy a paid plan</li>
        </ul>
        <p>
          A project made by someone else can ask you for anything, so don't type personal
          information into one. User content (like projects) is not vetted by Sprocket.
        </p>
      </>
    ),
  },
  {
    id: "playing",
    title: "Playing and reporting projects",
    body: (
      <>
        <p>You don't need an account to play a shared project or to join a multiplayer game.</p>
        <ul>
          <li>
            <strong>Shared projects</strong> run apart from the rest of Sprocket, so they can't
            reach your account, cookies or projects. A project can connect to other sites that its
            maker chose, and those sites have their own policies. Sprocket's blocks for doing that
            are off for accounts that are under 13 or have no known age.
          </li>
          <li>
            <strong>Views and copies.</strong> We count how many times a shared project is played
            and copied, but not by whom. We keep a total for each project, and the number of views
            on each day for about a year. To count each visitor once a day, we keep a scrambled form
            (a hash) of the IP address and the project. It changes every day, we delete it within
            about a day, and it isn't linked to an account. On busy days, we count only some
            visitors and estimate the rest.
          </li>
          <li>
            <strong>Multiplayer games.</strong> The other players see the name you type and what the
            game sends, such as where your character is or a message. Our server passes these on and
            keeps them only while the game is going. Use a nickname, and play only with people you
            know when a game asks for a code.
          </li>
          <li>
            <strong>Reports.</strong> If you report a project, a comment, or a profile, we keep the
            reason, anything you write, and a copy of the project's version or what the profile
            said. If you're signed in, we also keep which account sent it, so we can act on false
            reports. Only our team sees that. The person you report isn't told who did it. Enough
            reports hide a project or a comment by themselves, but never a profile. We then keep a
            project's file until our staff have looked at it. We delete the reports of a profile
            when our staff dismiss them, or when either account is deleted.
          </li>
          <li>
            <strong>Limits.</strong> To stop abuse, we count requests with a scrambled form of your
            IP address that changes every day. We don't keep the address.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: "use",
    title: "How we use information",
    body: (
      <>
        <p>We use the information above to:</p>
        <ul>
          <li>run Sprocket, keep you signed in, and save your work and course progress</li>
          <li>keep accounts and the service secure, and prevent abuse</li>
          <li>look into reports, and take down projects that break our terms</li>
          <li>answer you when you contact us</li>
          <li>meet our legal obligations</li>
        </ul>
        <p>
          <strong>What we don't do:</strong> we don't sell or rent personal information, show ads,
          build advertising profiles, send marketing email, or use your projects to train AI models.
        </p>
      </>
    ),
  },
  {
    id: "sharing",
    title: "How information is shared",
    body: (
      <>
        <p>We share personal information only in these cases:</p>
        <ul>
          <li>
            <strong>Service providers</strong> that run Sprocket on our behalf, under contracts that
            limit what they can do with it. Today that's Cloudflare, which hosts the site, the
            database, and stored projects and runs the safety model, and Resend, which delivers our
            emails and gets your email address and what the email says.
          </li>
          <li>
            <strong>Sign-in services you pick.</strong> If you sign in with Google or GitHub, that
            service learns that you signed in to Sprocket.
          </li>
          <li>
            <strong>People you share a project with.</strong> Anyone with the link sees your
            username and can play the project. You choose whether they can also see its blocks, open
            a copy, or put it on other sites. The project runs in their browser, so its whole file
            goes there either way. A link can be passed on. If you choose to show a project on your
            profile page, we may also pick it for Explore. We ask search engines not to list any.
          </li>
          <li>
            <strong>Apps you sign in to with Sprocket.</strong> People can put their projects on
            their own sites with a Sprocket sign-in. We ask you first, and the app gets your
            username, an ID that only that app gets, and its own cloud variables. It never gets your
            name or email. You can disconnect an app on your Account page.
          </li>
          <li>
            <strong>GitHub.</strong> When you push a project, GitHub gets it and its history. In a
            public repository, anyone can see them.
          </li>
          <li>
            <strong>A parent or guardian you add.</strong> If you're from 13 to 17, you can let one
            see your username, the lessons you started and finished, when, and how many wrong tries
            each lesson took, and either of you can end it at any time. We keep the email address
            you enter until then, or for about 7 days if nobody accepts.
          </li>
          <li>
            <strong>Safety and the law.</strong> When we believe in good faith that the law requires
            it, or that it's needed to protect someone's safety, including a child's. If someone
            legally demands your information, we'll tell you first, unless the law or someone's
            safety prevents it.
          </li>
          <li>
            <strong>If Sprocket changes hands,</strong> for example if another organization takes
            over running it. This policy would continue to protect your information, and we'd tell
            you before anything changes.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: "students",
    title: "Students and children",
    body: (
      <>
        <p>
          Sprocket is built for learners, many of them students, so keeping young people safe comes
          first in how it's designed.
        </p>
        <ul>
          <li>
            <strong>Accounts are for people 13 and older.</strong> Anyone younger can use Sprocket
            Studio without an account, and in that case we collect no personal information from
            them. They can't take the course, because it needs an account.
          </li>
          <li>
            <strong>Don't share your real name (for personal users under 18).</strong> The account
            has a username, its profile page starts hidden, and other people never see the email
            unless it joins an organization. Your organization may require your real name on your
            account, but it won't be shown to other personal users of Sprocket on your public
            profile.
          </li>
          <li>
            <strong>Careful defaults.</strong> Projects are private until you share them. Only
            people 18 and older can read or write comments, and each one is checked before others
            see it. A multiplayer game can list public rooms, where you play with people you don't
            know. It shows them only the name you type and what the game sends. Anyone can report a
            shared project, and we take down ones that break our terms.
          </li>
          <li>
            <strong>Extensions run in a sandbox.</strong> Add-ons made by others can only do what
            you allow, and can't reach your account.
          </li>
          <li>
            <strong>Parents and guardians.</strong> If you believe a child under 13 has created an
            account, contact us at <Mail to="privacy" /> and we'll delete it. You can also ask to
            see or delete a teen's account information.
          </li>
          <li>
            <strong>Schools.</strong> Sprocket for Education is coming later. Updates to this policy
            will explain how it works and what information is collected.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: "organizations",
    title: "Organizations and managed accounts",
    short:
      "If a school, club, or company made your account, it can see and manage everything in it. If you joined one with a personal account, the account stays yours, and it sees much less.",
    body: (
      <>
        <h3>Managed accounts</h3>
        <p>
          A managed account is one that an organization, such as a school, a club, or a company,
          made for you on its own email domain, or that was made when you first signed in through
          its sign-in page.
        </p>
        <ul>
          <li>
            <strong>How to know.</strong> Your account menu and your{" "}
            <Link to="/dashboard/account">Account page</Link> say "Managed by" and the
            organization's name. If you set a password with a link that the organization gave you,
            that page tells you first.
          </li>
          <li>
            <strong>What the organization can see and manage.</strong> Everything in the account:
            your username, email, projects (also ones you didn't share or that you deleted), lesson
            progress and work, settings, how you sign in, and when you're online. It decides how
            long you have the account. Some of this it can do on Sprocket, and it can ask us for the
            rest. Nobody can read your password, because we store it scrambled.
          </li>
          <li>
            <strong>What it gives us.</strong> It may give us information to run the account, such
            as your name, email, role, and class, and school records such as course grades. It's
            responsible for having the right to do that, including a parent's or guardian's
            permission where the law requires it.
          </li>
          <li>
            <strong>What it can ask us for.</strong> It may ask us for anything in the accounts it
            manages, such as course progress and grades. It may have a privacy policy of its own for
            what it does with that. Ask it first about changing or deleting something, and you can
            also write to us.
          </li>
          <li>
            <strong>When your time there ends.</strong> The account is deleted after 90 days, unless
            the organization lets you make it a personal account and you do. From then on, the
            organization can't see it. A personal or parent's email that you add for this is never
            shown to the organization.
          </li>
        </ul>
        <h3>Joining with a personal account</h3>
        <p>
          If you accept an invitation with an account of your own, it isn't a managed account, and
          it stays yours. The invitation page says what the organization can and can't do, and asks
          you to agree.
        </p>
        <ul>
          <li>
            Its owners, admins, and instructors see your name or username, your email, your role,
            and which of its teams you're in. Owners and admins also see when you're online, unless
            you appear offline.
          </li>
          <li>
            They can open the projects in teams that they're in with you. They can't open your own
            projects, or see your lesson progress, settings, or password, and we don't give them
            these either.
          </li>
          <li>You can leave at any time. The account is then yours alone again at once.</li>
        </ul>
      </>
    ),
  },
  {
    id: "rights",
    title: "Your choices and rights",
    body: (
      <>
        <ul>
          <li>
            <strong>See, change or download</strong> the information in your account, or ask us for
            a copy.
          </li>
          <li>
            <strong>Delete your account</strong> at any time. This removes your account, the
            projects stored with it, your course progress, and everything you shared, except what{" "}
            <a href="#retention">How long we keep information</a> lists. Projects saved on your
            device stay there, and so do copies that other people opened.
          </li>
          <li>
            <strong>Delete your account if you stop using it.</strong> This is off unless you turn
            it on in your Account page and pick a number of years. We then keep the last day you
            used Sprocket, and we email you 30 days before we delete anything.
          </li>
          <li>
            <strong>Clear what's on your device</strong> through your browser's settings or by
            removing the desktop app's data folder.
          </li>
        </ul>
        <p>
          Depending on where you live (for example in the European Economic Area, the United Kingdom
          or California), you may also have the right to object to or restrict how we use your
          information, to move it elsewhere, and to complain to your local data protection
          authority. To use any of these rights, contact us at <Mail to="privacy" />. We'll answer
          within 30 days, and we will not discriminate or retaliate against anyone for exercising
          these rights. If you don't hear from us by then, check that you sent it to the right email
          address and send it again.
        </p>
      </>
    ),
  },
  {
    id: "retention",
    title: "How long we keep information",
    body: (
      <p>
        We keep account information for as long as your account exists. When you delete your
        account, we remove it right away, and it leaves our backups within 30 days. If an account
        was banned, we keep a record of the ban after the account is deleted, so that signing up
        again doesn't end it. The record has the username, the reason, and scrambled forms (hashes)
        of the email address and sign-in accounts, never the addresses themselves. We delete it a
        year after the ban ends or is lifted. Basic request logs kept by our hosting provider for
        security are deleted on a short schedule. If we take a shared project down, we keep a record
        of it and the reports about it until its maker deletes their account, so it can't be shared
        again.
      </p>
    ),
  },
  {
    id: "security",
    title: "Keeping information secure",
    body: (
      <p>
        All connections to Sprocket are encrypted (HTTPS). Passwords are stored only as hashes,
        sign-in cookies are protected from scripts and other sites, and access to stored data is
        limited to what running Sprocket needs. No system is perfectly secure, but if a problem ever
        affects your information, we'll tell you promptly and explain what we're doing about it.
      </p>
    ),
  },
  {
    id: "transfers",
    title: "Where information is processed",
    body: (
      <p>
        Cloudflare runs a network of data centers around the world, so your information may be
        processed in the United States and other countries. Where the law requires it, these
        transfers are covered by appropriate safeguards, such as standard contractual clauses.
      </p>
    ),
  },
  {
    id: "tips",
    title: "Protecting your own privacy",
    body: (
      <ul>
        <li>Use a nickname rather than your full name.</li>
        <li>
          Keep personal details, such as where you live or go to school, out of your projects.
          Sharing a project shares everything in it, including its code and images.
        </li>
        <li>Don't share your password, and sign out on shared computers.</li>
      </ul>
    ),
  },
  {
    id: "questions",
    title: "Quick questions",
    body: (
      <>
        <section>
          <h3>Do I need an account?</h3>
          <p>Not for Sprocket Studio. You need one to take the course.</p>
        </section>
        <section>
          <h3>Can other people see my projects?</h3>
          <p>Only the ones you share, and you can stop sharing at any time.</p>
        </section>
        <section>
          <h3>Do you sell my information or show ads?</h3>
          <p>No.</p>
        </section>
        <section>
          <h3>Do you train AI on my projects?</h3>
          <p>No.</p>
        </section>
        <section>
          <h3>How do I get a copy of my information?</h3>
          <p>
            Go to “Download my data” on your Account page. You get a zip file with your account
            details, projects, and lesson progress.
          </p>
        </section>
        <section>
          <h3>What happens when I delete my account?</h3>
          <p>
            See <a href="#rights">Your choices and rights</a> and{" "}
            <a href="#retention">How long we keep information</a>.
          </p>
        </section>
      </>
    ),
  },
  {
    id: "changes",
    title: "Changes to this policy",
    body: (
      <p>
        If we change this policy, we'll update the date at the top. For important changes, we'll
        post a notice on the site at least 30 days before they take effect and email account
        holders. We won't start using information you've already given us in a new way without
        asking you first.
      </p>
    ),
  },
  {
    id: "contact",
    title: "Contact us",
    body: (
      <p>
        For questions or requests about privacy, contact <Mail to="privacy" />. Also, read the{" "}
        <Link to="/terms">Terms of Use</Link>.
      </p>
    ),
  },
];

function Privacy() {
  return <Legal title="Privacy Policy" intro={INTRO} summary={SUMMARY} sections={SECTIONS} />;
}
