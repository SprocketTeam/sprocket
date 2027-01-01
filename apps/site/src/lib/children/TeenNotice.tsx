/** What a teen's parent sees. The teen reads the same list before they ask. */
export function TeenNotice({ who }: { who: "parent" | "teen" }) {
  const [your, you] = who === "teen" ? ["your", "you"] : ["their", "they"];
  return (
    <div className="grid gap-2 text-sm">
      <p>{who === "teen" ? "Your parent or guardian sees:" : "You see:"}</p>
      <ul className="grid list-disc gap-1 pl-5 text-muted-fg">
        <li>{who === "teen" ? "Your" : "Their"} username</li>
        <li>The lessons {you} started and finished, and when</li>
        <li>How many wrong tries each lesson took</li>
      </ul>
      <p className="text-muted-fg">
        {who === "teen" ? "They don't" : "You don't"} see {your} projects, files, or settings, and
        can't change anything in {your} account.
      </p>
    </div>
  );
}
