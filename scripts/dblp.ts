import type { Publication } from "@research-vis/schema";

export type DblpImportResult = {
  publications: Publication[];
  errors: string[];
};

const DBLP_TYPE_MAP: Record<string, Publication["type"]> = {
  article: "journal",
  inproceedings: "conference",
  proceedings: "book",
  book: "book",
  incollection: "book",
  phdthesis: "non-peer-reviewed",
  mastersthesis: "non-peer-reviewed",
  informal: "non-peer-reviewed"
};

const DBLP_SUBTYPE_MAP: Record<string, string | null> = {
  incollection: "book chapter",
  phdthesis: "thesis",
  mastersthesis: "thesis",
  proceedings: "edited proceedings"
};

export function dblpUrlToXml(dblpUrl: string): string | null {
  const pidMatch = dblpUrl.match(/pid\/(.+?)(?:\.(?:html|xml))?$/);
  if (!pidMatch) return null;
  const pid = pidMatch[1].replace(/\.(html|xml)$/, "");
  return `https://dblp.org/pid/${pid}.xml`;
}

export function makeDblpId(key: string): string {
  return `dblp_${key.replace(/\//g, "_")}`;
}

export function parseDblpXml(xmlText: string): DblpImportResult {
  const errors: string[] = [];
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlText, "text/xml");
  const parseError = doc.querySelector("parsererror");
  if (parseError) {
    return { publications: [], errors: ["Failed to parse DBLP XML"] };
  }

  const publications: Publication[] = [];
  const entryTags = [
    "article",
    "inproceedings",
    "proceedings",
    "book",
    "incollection",
    "phdthesis",
    "mastersthesis"
  ];
  const selector = entryTags.map((tag) => `r > ${tag}`).join(", ");
  const entries = doc.querySelectorAll(selector);

  let idx = 0;
  for (const entry of entries) {
    idx += 1;
    try {
      const publication = parseDblpEntry(entry, idx);
      if (publication) publications.push(publication);
    } catch (error) {
      errors.push(`Entry ${idx}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  return { publications, errors };
}

function parseDblpEntry(entry: Element, idx: number): Publication | null {
  const tag = entry.tagName.toLowerCase();
  const key = entry.getAttribute("key") ?? `unknown_${idx}`;
  const title = textContent(entry, "title");
  if (!title) return null;

  const authors: string[] = [];
  for (const authorEl of entry.querySelectorAll("author")) {
    const name = authorEl.textContent?.trim();
    if (name) authors.push(name);
  }

  const yearStr = textContent(entry, "year");
  const year = yearStr ? parseInt(yearStr, 10) : 0;
  if (!year || Number.isNaN(year)) return null;

  const venue = textContent(entry, "journal") || textContent(entry, "booktitle") || "";
  let doi: string | undefined;
  let eeUrl: string | undefined;
  for (const eeEl of entry.querySelectorAll("ee")) {
    const url = eeEl.textContent?.trim();
    if (!url) continue;
    if (!eeUrl) eeUrl = url;
    const doiMatch = url.match(/doi\.org\/(.+)/);
    if (doiMatch) {
      doi = doiMatch[1];
      eeUrl = url;
      break;
    }
  }

  return {
    id: makeDblpId(key),
    title: title.replace(/\.$/, ""),
    authors,
    year,
    venue: venue || undefined,
    type: DBLP_TYPE_MAP[tag] ?? "unknown",
    subtype: DBLP_SUBTYPE_MAP[tag] ?? null,
    doi: doi ?? null,
    abstract: undefined,
    keywords: [],
    funding: [],
    sources: {
      dblp: `https://dblp.org/rec/${key}`,
      publisher: eeUrl
    },
    files: {},
    statuses: {
      abstract: "missing",
      pdf: "missing",
      bibtex: "found",
      metadata: "needs review"
    }
  };
}

function textContent(parent: Element, tag: string): string | null {
  return parent.querySelector(tag)?.textContent?.trim() ?? null;
}
