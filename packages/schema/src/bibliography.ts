import { decodeBibtexText } from "./latex";

export type BibliographyEntry = {
  key: string;
  title: string;
  year?: string;
  doi?: string;
  pdfUrl?: string;
  start: number;
  end: number;
};

export function scanBibliography(text: string): BibliographyEntry[] {
  const entries: BibliographyEntry[] = [];
  const header = /^[ \t]*@([a-z][\w-]*)\s*([({])/gim;
  for (const match of text.matchAll(header)) {
    if (entries.length && match.index < entries.at(-1)!.end) continue;
    const brace = match[2] === "{";
    let depth = 1;
    let braces = 0;
    let end = match.index + match[0].length;
    let quoted = false;
    for (; end < text.length && depth; end++) {
      const char = text[end];
      if (char === "\\") { end++; continue; }
      if (char === '"' && depth === 1 && braces === 0) quoted = !quoted;
      if (!quoted) {
        if (!brace && char === "{") braces++;
        if (!brace && char === "}") braces--;
        if (brace && char === "{" || !brace && braces === 0 && char === "(") depth++;
        if (brace && char === "}" || !brace && braces === 0 && char === ")") depth--;
      }
    }
    if (depth || ["string", "preamble", "comment"].includes(match[1].toLowerCase())) continue;
    const body = text.slice(match.index + match[0].length, end - 1);
    const comma = body.indexOf(",");
    const key = body.slice(0, comma).trim();
    if (comma <= 0 || !key) continue;
    const fields = new Map<string, string>();
    const attributes = /(?:^|,)\s*([\w-]+)\s*=\s*(?:\{((?:[^{}]|\{[^{}]*\})*)\}|"((?:\\.|[^"])*)"|(\d+))/g;
    for (const field of body.slice(comma + 1).matchAll(attributes)) {
      fields.set(field[1].toLowerCase(), (field[2] ?? field[3] ?? field[4]).trim());
    }
    const pdfUrl = [fields.get("pdf"), fields.get("url")].find((value) => value && /\.pdf(?:[?#]|$)|[?&]format=pdf\b/i.test(value));
    entries.push({
      key, title: decodeBibtexText(fields.get("title") ?? key),
      year: fields.get("year"), doi: fields.get("doi"), pdfUrl, start: match.index, end
    });
  }
  return entries;
}

export function removeBibliographyEntry(text: string, key: string): string {
  const entries = scanBibliography(text).filter((entry) => entry.key === key);
  for (const entry of entries.reverse()) text = text.slice(0, entry.start) + text.slice(entry.end);
  return text;
}
