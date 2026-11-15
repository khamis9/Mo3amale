// Pure: display wording for what Barry shows in chat. The agent's tools say "matter";
// the product says "case". Display only: stored data is untouched.

/** Replaces the word "matter" with "case", keeping capitalisation and plurals. */
export function caseWording(text: string): string {
  return text.replace(/\b([Mm])atter(s?)\b/g, (_m, m: string, s: string) => `${m === "M" ? "C" : "c"}ase${s}`);
}
