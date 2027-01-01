export function pluralOf(word: string): string {
  if (/[^aeiou]y$/i.test(word)) return `${word.slice(0, -1)}ies`;
  if (/(s|x|z|ch|sh)$/i.test(word)) return `${word}es`;
  return `${word}s`;
}

export function plural(count: number, word: string, many = pluralOf(word)): string {
  return `${count} ${count === 1 ? word : many}`;
}
