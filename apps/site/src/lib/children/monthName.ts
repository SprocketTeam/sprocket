import { MONTHS } from "#lib/account/client.ts";

/** "2031-05" as "May 2031". */
export function monthName(value: string): string {
  const [year, month] = value.split("-");
  return `${MONTHS[Number(month) - 1]} ${year}`;
}
