import { createHash } from "node:crypto";

import { load } from "cheerio";
import type { CheerioAPI } from "cheerio";
import type { CitationRecord, Publication } from "@research-vis/schema";

export type MergeResult = {
  publications: Publication[];
  imported: number;
  existing: number;
};

export function validateScholarProfileUrl(value: string): URL {
  const url = parseHttpsUrl(value, "Google Scholar");
  if (!isScholarHostname(url.hostname) || !url.searchParams.get("user")) {
    throw new ImportError(
      "Google Scholar URL must be a public Scholar profile URL containing a user parameter",
      400
    );
  }
  url.hash = "";
  return url;
}

export function parseScholarHtml(html: string, profileUrl: string): Publication[] {
  const $ = load(html);
  if (isScholarBlockPage($, html)) {
    throw new ImportError(
      "Google Scholar blocked the import request; wait and retry or update the saved profile URL",
      502
    );
  }

  const publications: Publication[] = [];
  $(".gsc_a_tr").each((_index, element) => {
    const row = $(element);
    const titleLink = row.find(".gsc_a_at").first();
    const title = titleLink.text().replace(/\s+/g, " ").trim();
    const year = parseYear(row.find(".gsc_a_y").first().text());
    if (!title || year === null) {
      return;
    }

    const grayLines = row.find(".gs_gray");
    const authors = grayLines
      .first()
      .text()
      .split(",")
      .map((author) => author.trim())
      .filter(isPresent);
    const detailHref = titleLink.attr("href");
    const detailUrl = detailHref ? new URL(detailHref, profileUrl).toString() : undefined;
    const pdfHref = row
      .find("a")
      .toArray()
      .map((anchor) => $(anchor).attr("href"))
      .find((href): href is string => Boolean(href && isDirectPdfUrl(href)));
    const sources: Publication["sources"] = {
      google_scholar: profileUrl
    };
    if (detailUrl) {
      sources.google_scholar_detail = detailUrl;
    }
    if (pdfHref) {
      sources.pdf = new URL(pdfHref, profileUrl).toString();
    }

    publications.push({
      id: stablePublicationId(null, title, year),
      title,
      authors,
      year,
      venue: grayLines.eq(1).text().replace(/\s+/g, " ").trim() || undefined,
      type: "unknown",
      subtype: null,
      doi: null,
      citation_count: parseCitationCount(row.text()),
      citing_publications: [],
      cited_publications: [],
      keywords: [],
      funding: [],
      sources,
      files: {},
      statuses: {
        metadata: "ok",
        pdf: pdfHref ? "found" : undefined
      }
    });
  });

  return publications;
}

/** Parses a Google Scholar BibTeX export without depending on a browser-only parser. */
export function parseBibtex(text: string, scholarUrl: string): Publication[] {
  const entries = text.split(/^@(?=[a-zA-Z])/gm).filter(Boolean).map((entry) => `@${entry}`);
  const publications: Publication[] = [];
  for (const entry of entries) {
    const fields = new Map<string, string>();
    for (const match of entry.matchAll(/(\w+)\s*=\s*\{((?:[^{}]|\{[^{}]*\})*)\}\s*,?|(\w+)\s*=\s*"([^"]*)"\s*,?/g)) {
      const fieldName = match[1] || match[3];
      if (fieldName) fields.set(fieldName.toLowerCase(), cleanBibtex(match[2] || match[4] || ""));
    }
    const title = fields.get("title");
    const year = parseYear(fields.get("year") ?? "");
    if (!title || year === null) continue;
    const doi = normalizeDoi(fields.get("doi")) ?? null;
    const authors = (fields.get("author") ?? "")
      .split(/\s+and\s+/i).map((author) => author.trim()).filter(isPresent);
    publications.push({
      id: stablePublicationId(doi, title, year), title, authors, year,
      venue: fields.get("journal") ?? fields.get("booktitle") ?? fields.get("publisher"),
      type: bibtexType(entry), subtype: null, doi, citation_count: 0,
      citing_publications: [], cited_publications: [], keywords: [], funding: [],
      sources: { google_scholar: scholarUrl, bibtex: "uploaded" }, files: {},
      statuses: { metadata: "ok", bibtex: "uploaded" }
    });
  }
  if (!publications.length) throw new ImportError("No valid publication entries were found in the BibTeX file", 400);
  return publications;
}

export function parseScholarCitationResults(html: string): CitationRecord[] {
  const $ = load(html);
  if (isScholarBlockPage($, html)) throw new ImportError("Google Scholar blocked citation collection; wait and retry", 502);
  const records: CitationRecord[] = [];
  $(".gs_ri").each((_index, element) => {
    const row = $(element);
    const anchor = row.find(".gs_rt a").first();
    const title = anchor.text().replace(/\s+/g, " ").trim() || row.find(".gs_rt").text().replace(/\s+/g, " ").trim();
    if (!title) return;
    const meta = row.find(".gs_a").first().text();
    const year = parseYear(meta);
    const authors = meta.split(" - ")[0]?.split(",").map((a) => a.trim()).filter(isPresent) ?? [];
    records.push({ title, authors, year, venue: meta || undefined });
  });
  return records;
}

export async function fetchScholarCitations(publication: Publication, fetcher: typeof fetch = fetch): Promise<CitationRecord[]> {
  const detail = publication.sources.google_scholar_detail;
  if (!detail) return [];
  const detailUrl = new URL(detail);
  const citationForView = detailUrl.searchParams.get("citation_for_view");
  if (!citationForView) return [];
  const citedByUrl = new URL("/scholar", detailUrl.origin);
  citedByUrl.searchParams.set("cites", citationForView.split(":").at(-1) ?? citationForView);
  citedByUrl.searchParams.set("hl", "en");
  const all: CitationRecord[] = [];
  for (let page = 0; page < 10; page += 1) {
    const pageUrl = new URL(citedByUrl);
    pageUrl.searchParams.set("start", String(page * 100));
    pageUrl.searchParams.set("num", "100");
    const response = await fetchUpstream(pageUrl, fetcher, "Google Scholar", "text/html");
    const results = parseScholarCitationResults(await response.text());
    all.push(...results);
    if (results.length < 100) break;
  }
  return all;
}

export async function fetchScholarPublications(
  savedUrl: string,
  fetcher: typeof fetch = fetch
): Promise<Publication[]> {
  const profileUrl = validateScholarProfileUrl(savedUrl);
  const all: Publication[] = [];
  const maximumPages = 10;

  for (let page = 0; page < maximumPages; page += 1) {
    const pageUrl = new URL(profileUrl);
    pageUrl.searchParams.set("cstart", String(page * 100));
    pageUrl.searchParams.set("pagesize", "100");
    const response = await fetchUpstream(pageUrl, fetcher, "Google Scholar", "text/html");
    const html = await response.text();
    const pagePublications = parseScholarHtml(html, profileUrl.toString());
    all.push(...pagePublications);
    if (pagePublications.length < 100) {
      break;
    }
  }

  return all;
}

export function mergePublications(
  existing: Publication[],
  incoming: Publication[]
): MergeResult {
  const publications = structuredClone(existing);
  const byDoi = new Map<string, Publication>();
  const byTitleYear = new Map<string, Publication>();

  for (const publication of publications) {
    indexPublication(publication, byDoi, byTitleYear);
  }

  let imported = 0;
  let existingCount = 0;
  for (const candidate of incoming) {
    const match = findMatch(candidate, byDoi, byTitleYear);
    if (match) {
      mergeMissingSourceUrls(match, candidate);
      existingCount += 1;
      continue;
    }

    const added = structuredClone(candidate);
    publications.push(added);
    indexPublication(added, byDoi, byTitleYear);
    imported += 1;
  }

  return { publications, imported, existing: existingCount };
}

export function normalizeDoi(value: string | null | undefined): string | null {
  if (!value) {
    return null;
  }
  const normalized = value
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\/(?:dx\.)?doi\.org\//, "")
    .replace(/^doi:\s*/, "")
    .replace(/[.,;)\]]+$/, "");
  return normalized || null;
}

export function normalizedTitleYear(title: string, year: number): string {
  const normalizedTitle = title
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
  return `${normalizedTitle}|${year}`;
}

function stablePublicationId(doi: string | null, title: string, year: number): string {
  const identity = normalizeDoi(doi) ?? normalizedTitleYear(title, year);
  return `pub_${createHash("sha256").update(identity).digest("hex").slice(0, 20)}`;
}

function indexPublication(
  publication: Publication,
  byDoi: Map<string, Publication>,
  byTitleYear: Map<string, Publication>
): void {
  const doi = normalizeDoi(publication.doi);
  if (doi) {
    byDoi.set(doi, publication);
  }
  byTitleYear.set(normalizedTitleYear(publication.title, publication.year), publication);
}

function findMatch(
  publication: Publication,
  byDoi: Map<string, Publication>,
  byTitleYear: Map<string, Publication>
): Publication | undefined {
  const doi = normalizeDoi(publication.doi);
  return (doi ? byDoi.get(doi) : undefined)
    ?? byTitleYear.get(normalizedTitleYear(publication.title, publication.year));
}

function mergeMissingSourceUrls(existing: Publication, incoming: Publication): void {
  existing.sources.google_scholar ??= incoming.sources.google_scholar;
  existing.sources.google_scholar_detail ??= incoming.sources.google_scholar_detail;
  existing.sources.pdf ??= incoming.sources.pdf;
  existing.sources.publisher ??= incoming.sources.publisher;
}

function parseYear(value: string): number | null {
  const match = /\b(18|19|20|21)\d{2}\b/.exec(value);
  if (!match) {
    return null;
  }
  const year = Number(match[0]);
  return year >= 1800 && year <= 2200 ? year : null;
}

function parseCitationCount(value: string): number {
  const match = /cited by\s+([\d,]+)/i.exec(value);
  return match ? Number(match[1].replace(/,/g, "")) : 0;
}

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

function cleanBibtex(value: string): string {
  return decodeBibtexText(value);
}

function bibtexType(entry: string): Publication["type"] {
  const kind = /^@(\w+)/.exec(entry)?.[1].toLowerCase();
  if (kind === "article") return "journal";
  if (["inproceedings", "conference", "proceedings"].includes(kind ?? "")) return "conference";
  if (kind === "book") return "book";
  return "unknown";
}

function isPresent(value: string): boolean {
  return value.length > 0;
}

function isDirectPdfUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return /\.pdf$/i.test(url.pathname) || url.searchParams.get("format")?.toLowerCase() === "pdf";
  } catch {
    return false;
  }
}

function isScholarBlockPage($: CheerioAPI, html: string): boolean {
  const normalized = `${$("title").text()} ${$("body").text()} ${html.slice(0, 1000)}`.toLowerCase();
  return normalized.includes("unusual traffic")
    || normalized.includes("not a robot")
    || normalized.includes("captcha")
    || $("#gs_captcha_f").length > 0;
}

function isScholarHostname(hostname: string): boolean {
  return hostname === "scholar.google.com"
    || /^scholar\.google\.[a-z]{2,3}(?:\.[a-z]{2})?$/.test(hostname);
}

function parseHttpsUrl(value: string, source: string): URL {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new ImportError(`${source} profile URL is invalid`, 400);
  }
  if (url.protocol !== "https:" || url.username || url.password) {
    throw new ImportError(`${source} profile URL must use HTTPS`, 400);
  }
  return url;
}

async function fetchUpstream(
  url: URL,
  fetcher: typeof fetch,
  source: string,
  accept: string
): Promise<Response> {
  let response: Response;
  try {
    response = await fetcher(url, {
      headers: {
        accept,
        "user-agent": "ResearchVisualization/0.1 (+profile import)"
      },
      redirect: "follow",
      signal: AbortSignal.timeout(20_000)
    });
  } catch (error) {
    const detail = error instanceof Error && error.name === "TimeoutError"
      ? "timed out"
      : "could not be reached";
    throw new ImportError(`${source} ${detail}`);
  }
  if (!response.ok) {
    const blocked = response.status === 403 || response.status === 429;
    throw new ImportError(
      blocked
        ? `${source} blocked the import request (HTTP ${response.status})`
        : `${source} returned HTTP ${response.status}`
    );
  }
  return response;
}

export class ImportError extends Error {
  constructor(message: string, readonly status = 502) {
    super(message);
  }
}
