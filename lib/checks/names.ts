// Comparing two spellings of a person's name. Pure. Conservative on purpose:
// only writing differences are ignored (case, accents, punctuation, spacing,
// word order, Arabic letter variants). No transliteration, no fuzzy matching:
// "Jurj" and "Georges" stay different and go to the lawyer.

const ARABIC_VARIANTS: [RegExp, string][] = [
  [/[أإآٱ]/g, "ا"], // alef forms
  [/ة/g, "ه"], // taa marbuta
  [/ى/g, "ي"], // alef maqsura
  [/ـ/g, ""], // tatweel
];

/** Lowercase, accent-free, punctuation-free words in sorted order. "" when nothing is left. */
export function normalizeName(name: string): string {
  let s = name.normalize("NFKD").replace(/\p{M}/gu, ""); // accents and Arabic harakat are combining marks
  for (const [pattern, replacement] of ARABIC_VARIANTS) s = s.replace(pattern, replacement);
  s = s
    .toLocaleLowerCase("en")
    .replace(/['’`]/g, "") // O'Neil = ONeil
    .replace(/[^\p{L}\p{N}]+/gu, " ") // hyphens, dots, commas: word breaks
    .trim();
  return s ? s.split(" ").sort().join(" ") : "";
}

/** True when the two spellings differ only in writing, never when either is empty after normalizing. */
export function sameNameVariant(a: string, b: string): boolean {
  const na = normalizeName(a);
  return na !== "" && na === normalizeName(b);
}
