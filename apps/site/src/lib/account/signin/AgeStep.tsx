import { BirthMonth } from "../BirthMonth.tsx";
import { Card } from "../Card.tsx";
import { bornIn, confirmAge, type AgeVerdict } from "../client.ts";
import type { Flow } from "./flow.ts";
import { TermsLinks } from "./TermsLinks.tsx";
import { LinkButton, StepForm } from "./StepForm.tsx";

export function AgeStep({ flow, onAge }: { flow: Flow; onAge: (age: AgeVerdict) => void }) {
  const { month, year } = flow.fields;

  const submit = async () => {
    const born = bornIn(month, year);
    if (!born) return "Enter the month and year you were born.";
    onAge(await confirmAge(born.year, born.month));
  };

  return (
    <Card
      title="Create Account"
      description="What month and year were you born? People of all ages can use Sprocket Studio."
    >
      <StepForm
        submit="Continue"
        busy={flow.busy}
        problem={flow.problem}
        onSubmit={() => void flow.run(submit)}
        other={<LinkButton onClick={() => flow.go("email")}>I have an account</LinkButton>}
      >
        <BirthMonth month={month} year={year} onChange={flow.set} />
        <p className="text-xs text-muted-fg">
          By creating an account, you agree to the <TermsLinks guidelines />.
        </p>
        <p className="text-sm text-muted-fg">We don't share your birthday with anyone.</p>
      </StepForm>
    </Card>
  );
}
