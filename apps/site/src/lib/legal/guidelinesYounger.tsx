import { Link } from "@tanstack/react-router";
import type { LegalSection } from "./Legal.tsx";
import { Mail } from "./Mail.tsx";
import { OVERVIEW } from "./overview.ts";

const sections: LegalSection[] = [
  {
    id: "where",
    title: "When to follow them",
    body: (
      <>
        <p>
          Follow these rules in everything that other people can see. That's projects you share,
          comments, your profile, and your name in games.
        </p>
        <p>
          Projects that only you can open don't have to follow them, but they still can't have
          anything illegal.
        </p>
      </>
    ),
  },
  {
    id: "kind",
    title: "Be kind and respectful",
    body: (
      <ul>
        <li>
          People here have different ages, countries, religions, and families. Welcome them all.
        </li>
        <li>Never bully, threaten, or make fun of anyone, also not as a joke.</li>
        <li>When you give feedback, say something you like, and something that could be better.</li>
        <li>Don't make a project about a real person to make them look bad.</li>
      </ul>
    ),
  },
  {
    id: "language",
    title: "Keep it friendly for everyone",
    body: (
      <ul>
        <li>No swearing or rude words, also not with symbols or spaces in them.</li>
        <li>Nothing that's only for adults, in words, pictures, or sounds.</li>
        <li>
          Cartoon fights are OK. Blood, injuries, cruelty, and anything about hurting yourself
          aren't.
        </li>
        <li>Nothing about drugs, alcohol, vaping, or betting real money.</li>
        <li>If your project is scary, say so at the start.</li>
      </ul>
    ),
  },
  {
    id: "safe",
    title: "Keep private things private",
    body: (
      <>
        <ul>
          <li>
            Don't share your full name, address, phone number, school, or passwords, or anyone
            else's.
          </li>
          <li>Don't ask other people for them, or to talk in another app.</li>
          <li>Don't pretend to be someone else.</li>
        </ul>
        <p>If someone asks you for these, don't answer. Tell an adult you trust.</p>
      </>
    ),
  },
  {
    id: "credit",
    title: "Share, and give credit",
    body: (
      <p>
        You can remix a project when its maker allows it. Say whose project you started from, and
        whose pictures, music, and code you used. Use only what you made or may use.
      </p>
    ),
  },
  {
    id: "hacking",
    title: "No hacking",
    body: (
      <p>
        Don't try to get into other people's accounts, or into parts of Sprocket that you aren't
        allowed to use, and don't make anything that harms a computer. If you find a way in by
        accident, tell us at <Mail to="security" />, and don't tell anyone else until it's fixed.
      </p>
    ),
  },
  {
    id: "checks",
    title: "Help keep Sprocket friendly",
    body: (
      <>
        <p>
          If you see something that breaks these rules, press <strong>Report</strong>. Nobody finds
          out that it was you. You can also write to <Mail to="support" />.
        </p>
        <p>
          Sprocket checks what you share. If it finds a problem, it shows you where, and you can fix
          it. When someone breaks the rules, we can take a project down, stop them from sharing for
          a week, or ban their account. If you think we made a mistake, write to us.
        </p>
        <p>
          If someone is in danger, or you feel like hurting yourself, don't wait: tell an adult you
          trust, or call your local emergency number.
        </p>
        <p>
          Our <Link to="/terms">Terms of Use</Link> say more. Ask a parent, guardian, or teacher to
          read them with you.
        </p>
      </>
    ),
  },
];

/** The same rules as for older people, in short sentences. A change to one is a change to both. */
export const YOUNGER = {
  intro: (
    <p>
      People of all ages make and share things on Sprocket. These rules help everyone feel safe and
      welcome.
    </p>
  ),
  summary: OVERVIEW.younger,
  sections,
};
