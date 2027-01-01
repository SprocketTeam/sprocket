import { RiArrowDownSLine } from "@remixicon/react";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@sprocket/ui/chrome/accordion";
import { Link } from "@tanstack/react-router";

const QUESTIONS = [
  {
    question: "Is Sprocket meant to replace Scratch?",
    answer: (
      <>
        No.{" "}
        <a href="https://scratch.mit.edu" target="_blank" rel="noopener noreferrer">
          Scratch
        </a>{" "}
        is a great place to start, and Sprocket isn't trying to take its place. Sprocket is for
        building apps and games in blocks, TypeScript, or both. We aren't affiliated with Scratch or
        the Scratch Foundation, and they don't endorse Sprocket.
      </>
    ),
  },
  {
    question: "Is it free?",
    answer: (
      <>
        Yes. Sprocket Studio and some courses are free, and Sprocket is open source (MIT license).
      </>
    ),
  },
  {
    question: "Do I need an account?",
    answer: (
      <>
        No. Sprocket Studio is free to use without a Sprocket account. But creating a FREE account
        gives you sweet benefits like complimentary courses, access to Sprocket Cloud, unlocks cloud
        variables in your projects, and more. You must be 13 or older to create one yourself.
      </>
    ),
  },
  {
    question: "Do I need to know how to code?",
    answer: (
      <>
        No. You can start with blocks and look at the TypeScript they make whenever you want. Try
        the <Link to="/academy">Start Coding course</Link>, which is meant for people who are new to
        it.
      </>
    ),
  },
  {
    question: "Where are my projects saved?",
    answer: (
      <>
        In your browser or as a file by default. If you sign in, you can also keep copies in
        Sprocket Cloud and open them on any of your devices.
      </>
    ),
  },
  {
    question: "Who owns what I make?",
    answer: <>You do. We don't claim any rights to your projects.</>,
  },
];

export function Faq() {
  return (
    <section id="faq" className="grid scroll-mt-28 gap-6 lg:grid-cols-[1fr_2fr] lg:gap-16">
      <h2 className="font-heading text-2xl font-semibold tracking-tight text-balance">
        Frequently asked questions
      </h2>
      <Accordion defaultValue={[QUESTIONS[0]!.question]} className="divide-y border-y">
        {QUESTIONS.map(({ question, answer }) => (
          <AccordionItem key={question} value={question}>
            <AccordionTrigger className="group flex w-full items-center justify-between gap-4 py-4 text-left font-heading font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring/50">
              {question}
              <RiArrowDownSLine className="size-5 shrink-0 text-muted-fg transition-transform group-data-open:rotate-180" />
            </AccordionTrigger>
            <AccordionContent>
              <p className="max-w-[65ch] pb-5 text-pretty text-muted-fg">{answer}</p>
            </AccordionContent>
          </AccordionItem>
        ))}
      </Accordion>
    </section>
  );
}
