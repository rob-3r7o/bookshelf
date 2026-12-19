// Year of an Open Library free-text date ("2008", "May 2008", "c1999", "[1999]", "5 May 2008").

/** The first stand-alone run of four digits, as a year; null when there is none (or "0000"). */
export function yearFromDateText(text: string | null | undefined): number | null {
  if (!text) return null;
  const match = /(?<!\d)\d{4}(?!\d)/.exec(text);
  if (!match) return null;
  const year = Number(match[0]);
  return year > 0 ? year : null;
}
