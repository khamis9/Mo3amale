import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeName, sameNameVariant } from "../../../lib/checks/names.ts";

test("case, accents, punctuation, spacing and word order do not make two names different", () => {
  for (const [a, b] of [
    ["Georges El-Khoury", "georges el khoury"],
    ["KHOURY Georges", "Georges Khoury"],
    ["Hélène  Haddad", "Helene Haddad"],
    ["O'Neil Saad", "ONeil Saad"],
  ]) {
    assert.equal(sameNameVariant(a, b), true, `${a} ~ ${b}`);
  }
});

test("Arabic letter variants and vowel marks are normalized", () => {
  assert.equal(sameNameVariant("أحمد", "احمد"), true); // alef with hamza
  assert.equal(sameNameVariant("فاطمة", "فاطمه"), true); // taa marbuta
  assert.equal(sameNameVariant("مصطفى", "مصطفي"), true); // alef maqsura
  assert.equal(sameNameVariant("مُحَمَّد", "محمد"), true); // harakat
  assert.equal(sameNameVariant("محـــمد", "محمد"), true); // tatweel
});

test("different names stay different: no transliteration, no dropped words, no fuzzy guessing", () => {
  for (const [a, b] of [
    ["Jurj Khouri", "Georges Khoury"], // Arabizi vs French: the lawyer decides
    ["El Khoury Georges", "Georges Khoury"], // an extra word is not a variant
    ["Marie Haddad", "Maria Haddad"], // one letter apart is a different name
    ["Georges Khoury", "Georges Khoury Jr"],
  ]) {
    assert.equal(sameNameVariant(a, b), false, `${a} !~ ${b}`);
  }
});

test("a name that normalizes to nothing never matches", () => {
  assert.equal(normalizeName(" -- "), "");
  assert.equal(sameNameVariant("--", "..."), false);
});
