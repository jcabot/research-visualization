const LATEX_SPECIALS: Record<string, string> = {
  ss: "ß",
  ae: "æ",
  AE: "Æ",
  oe: "œ",
  OE: "Œ",
  aa: "å",
  AA: "Å",
  o: "ø",
  O: "Ø",
  l: "ł",
  L: "Ł",
  i: "ı",
  j: "ȷ"
};

const LATEX_ACCENTS: Record<string, Record<string, string>> = {
  "'": {
    a: "á", A: "Á", e: "é", E: "É", i: "í", I: "Í", o: "ó", O: "Ó", u: "ú", U: "Ú",
    y: "ý", Y: "Ý", n: "ń", N: "Ń", c: "ć", C: "Ć", s: "ś", S: "Ś", z: "ź", Z: "Ź",
    l: "ĺ", L: "Ĺ", r: "ŕ", R: "Ŕ"
  },
  "`": {
    a: "à", A: "À", e: "è", E: "È", i: "ì", I: "Ì", o: "ò", O: "Ò", u: "ù", U: "Ù"
  },
  "^": {
    a: "â", A: "Â", e: "ê", E: "Ê", i: "î", I: "Î", o: "ô", O: "Ô", u: "û", U: "Û"
  },
  '"': {
    a: "ä", A: "Ä", e: "ë", E: "Ë", i: "ï", I: "Ï", o: "ö", O: "Ö", u: "ü", U: "Ü",
    y: "ÿ", Y: "Ÿ"
  },
  "~": {
    a: "ã", A: "Ã", n: "ñ", N: "Ñ", o: "õ", O: "Õ"
  },
  "=": {
    a: "ā", A: "Ā", e: "ē", E: "Ē", i: "ī", I: "Ī", o: "ō", O: "Ō", u: "ū", U: "Ū"
  },
  ".": {
    z: "ż", Z: "Ż", e: "ė", E: "Ė", i: "İ"
  },
  u: {
    a: "ă", A: "Ă", e: "ĕ", E: "Ĕ", g: "ğ", G: "Ğ", i: "ĭ", I: "Ĭ", o: "ŏ", O: "Ŏ",
    u: "ŭ", U: "Ŭ"
  },
  v: {
    c: "č", C: "Č", d: "ď", D: "Ď", e: "ě", E: "Ě", n: "ň", N: "Ň", r: "ř", R: "Ř",
    s: "š", S: "Š", t: "ť", T: "Ť", z: "ž", Z: "Ž", a: "ǎ", A: "Ǎ"
  },
  H: { o: "ő", O: "Ő", u: "ű", U: "Ű" },
  c: { c: "ç", C: "Ç", s: "ş", S: "Ş", t: "ţ", T: "Ţ" },
  k: { a: "ą", A: "Ą", e: "ę", E: "Ę", i: "į", I: "Į", u: "ų", U: "Ų" },
  r: { a: "å", A: "Å", u: "ů", U: "Ů" }
};

const LATEX_ACCENT_MARK = "['`\"^~=.uvHckr]";

export function decodeBibtexText(value: string): string {
  let text = value;
  text = text.replace(/\{\\([A-Za-z]+)\}/g, (match, name: string) => LATEX_SPECIALS[name] ?? match);
  text = text.replace(
    new RegExp(`\\{\\\\(${LATEX_ACCENT_MARK})\\{([A-Za-z])\\}\\}`, "g"),
    (_match, accent: string, letter: string) => applyLatexAccent(accent, letter)
  );
  text = text.replace(
    new RegExp(`\\{\\\\(${LATEX_ACCENT_MARK})([A-Za-z])\\}`, "g"),
    (_match, accent: string, letter: string) => applyLatexAccent(accent, letter)
  );
  text = text.replace(
    new RegExp(`\\\\(${LATEX_ACCENT_MARK})\\{([A-Za-z])\\}`, "g"),
    (_match, accent: string, letter: string) => applyLatexAccent(accent, letter)
  );
  text = text.replace(
    new RegExp(`\\\\(${LATEX_ACCENT_MARK})([A-Za-z])`, "g"),
    (_match, accent: string, letter: string) => applyLatexAccent(accent, letter)
  );
  text = text.replace(/\\(ss|ae|oe|aa|AE|OE|AA|o|O|l|L|i|j)\b/g, (match, name: string) => (
    LATEX_SPECIALS[name] ?? match
  ));
  return text.replace(/[{}]/g, "").replace(/\s+/g, " ").trim();
}

function applyLatexAccent(accent: string, letter: string): string {
  return LATEX_ACCENTS[accent]?.[letter] ?? letter;
}

function foldName(value: string): string {
  return decodeBibtexText(value)
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9, ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function givenAndFamily(name: string): { given: string; family: string } {
  const folded = foldName(name);
  if (folded.includes(",")) {
    const [family, ...rest] = folded.split(",");
    return { family: family.trim(), given: rest.join(" ").trim() };
  }
  const parts = folded.split(" ").filter(Boolean);
  return {
    family: parts.at(-1) ?? "",
    given: parts.slice(0, -1).join(" ")
  };
}

function givenNamesMatch(left: string, right: string): boolean {
  if (!left || !right) {
    return true;
  }
  if (left === right) {
    return true;
  }
  const leftTokens = left.split(" ");
  const rightTokens = right.split(" ");
  const shorter = leftTokens.length <= rightTokens.length ? leftTokens : rightTokens;
  const longer = leftTokens.length <= rightTokens.length ? rightTokens : leftTokens;
  return shorter.every((token, index) => (
    token === longer[index] || token[0] === longer[index][0]
  ));
}

export function isSameAuthor(author: string, researcher: string): boolean {
  const left = givenAndFamily(author);
  const right = givenAndFamily(researcher);
  if (!left.family || !right.family || left.family !== right.family) {
    return false;
  }
  return givenNamesMatch(left.given, right.given);
}
