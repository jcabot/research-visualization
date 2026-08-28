import { createHash } from "node:crypto";

import { load } from "cheerio";
import type { CheerioAPI } from "cheerio";
import { XMLParser } from "fast-xml-parser";
import type { Publication } from "@research-vis/schema";

export type ImportSource = "dblp" | "scholar";

export type MergeResult = {
  publications: Publication[];
  imported: number;
  existing: number;
};

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  trimValues: true,
  parseTagValue: false,
  processEntities: true
});

export function validateDblpProfileUrl(value: string): URL {
  const url = parseHttpsUrl(value, "DBLP");
  if (url.hostname !== "dblp.org" || !/^\/pid\/[^/]+\/[^/]+(?:\.html|\.xml)?$/.test(url.pathname)) {
    throw new ImportError("DBLP URL must be a public dblp.org/pid/... profile URL", 400);
  }
  url.hash = "";
  return url;
}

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

export function parseDblpXml(xml: string, profileUrl: string): Publication[] {
  let document: unknown;
  try {
    document = xmlParser.parse(flattenDblpTitleMarkup(xml));
  } catch {
    throw new ImportError("DBLP returned malformed XML");
  }

  const root = asRecord(asRecord(document)?.dblpperson);
  const records = asArray(root?.r);
  const publications: Publication[] = [];

  for (const wrappedRecord of records) {
    const wrapper = asRecord(wrappedRecord);
    if (!wrapper) {
      continue;
    }
    const entryPair = Object.entries(wrapper).find(([key]) => DBLP_ENTRY_TYPES.has(key));
    if (!entryPair) {
      continue;
    }
    const [entryType, rawEntry] = entryPair;
    const entry = asRecord(rawEntry);
    const title = textValue(entry?.title);
    const year = parseYear(textValue(entry?.year));
    if (!entry || !title || year === null) {
      continue;
    }

    const authors = asArray(entry.author).map(textValue).filter(isPresent);
    const electronicEditions = asArray(entry.ee).map(textValue).filter(isPresent);
    const doi = firstDoi(textValue(entry.doi), electronicEditions);
    const pdf = electronicEditions.find(isDirectPdfUrl);
    const key = textValue(entry["@_key"]) || textValue(wrapper["@_key"]);
    const sources: Publication["sources"] = {
      dblp: key ? `https://dblp.org/rec/${encodeURI(key)}` : profileUrl
    };
    if (pdf) {
      sources.pdf = pdf;
    }
    const publisher = electronicEditions.find((url) => !isDirectPdfUrl(url));
    if (publisher) {
      sources.publisher = publisher;
    }

    publications.push({
      id: stablePublicationId(doi, title, year),
      title,
      authors,
      year,
      venue: textValue(entry.journal) || textValue(entry.booktitle) || undefined,
      type: mapDblpType(entryType),
      subtype: null,
      doi,
      keywords: [],
      funding: [],
      sources,
      files: {},
      statuses: {
        metadata: "ok",
        pdf: pdf ? "found" : undefined
      }
    });
  }

  return publications;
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

export async function fetchDblpPublications(
  savedUrl: string,
  fetcher: typeof fetch = fetch
): Promise<Publication[]> {
  const profileUrl = validateDblpProfileUrl(savedUrl);
  const xmlUrl = new URL(profileUrl);
  xmlUrl.pathname = xmlUrl.pathname.replace(/\.(?:html|xml)$/, "") + ".xml";
  const response = await fetchUpstream(xmlUrl, fetcher, "DBLP", "application/xml,text/xml");
  const xml = await response.text();
  const publications = parseDblpXml(xml, profileUrl.toString());
  if (publications.length === 0 && !xml.includes("<dblpperson")) {
    throw new ImportError("DBLP returned an unexpected response");
  }
  return publications;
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
  incoming: Publication[],
  source: ImportSource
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
      mergeMissingSourceUrls(match, candidate, source);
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

function mergeMissingSourceUrls(
  existing: Publication,
  incoming: Publication,
  source: ImportSource
): void {
  if (source === "dblp") {
    existing.sources.dblp ??= incoming.sources.dblp;
  } else if (source === "scholar") {
    existing.sources.google_scholar ??= incoming.sources.google_scholar;
    existing.sources.google_scholar_detail ??= incoming.sources.google_scholar_detail;
  } else {
    const exhaustive: never = source;
    throw new Error(`Unsupported import source: ${String(exhaustive)}`);
  }
  existing.sources.pdf ??= incoming.sources.pdf;
  existing.sources.publisher ??= incoming.sources.publisher;
}

function mapDblpType(entryType: string): Publication["type"] {
  switch (entryType) {
    case "article":
      return "journal";
    case "inproceedings":
      return "conference";
    case "book":
    case "incollection":
      return "book";
    case "phdthesis":
    case "mastersthesis":
    case "proceedings":
    case "www":
      return "non-peer-reviewed";
    default:
      return "unknown";
  }
}

function firstDoi(explicit: string, urls: string[]): string | null {
  const normalizedExplicit = normalizeDoi(explicit);
  if (normalizedExplicit) {
    return normalizedExplicit;
  }
  for (const url of urls) {
    const match = /(?:doi\.org\/|doi:)(10\.\d{4,9}\/[^\s?#]+)/i.exec(url);
    if (match?.[1]) {
      return normalizeDoi(decodeURIComponent(match[1]));
    }
  }
  return null;
}

function flattenDblpTitleMarkup(xml: string): string {
  return xml.replace(
    /(<title\b[^>]*>)([\s\S]*?)(<\/title>)/gi,
    (_match, opening: string, title: string, closing: string) => (
      `${opening}${title.replace(/<\/?[^>]+>/g, " ")}${closing}`
    )
  );
}

function textValue(value: unknown): string {
  if (typeof value === "string" || typeof value === "number") {
    return String(value).replace(/\s+/g, " ").trim();
  }
  if (Array.isArray(value)) {
    return value.map(textValue).filter(isPresent).join(" ").replace(/\s+/g, " ").trim();
  }
  const record = asRecord(value);
  if (!record) {
    return "";
  }
  if ("#text" in record) {
    return textValue(record["#text"]);
  }
  return Object.entries(record)
    .filter(([key]) => !key.startsWith("@_"))
    .map(([, child]) => textValue(child))
    .filter(isPresent)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

function parseYear(value: string): number | null {
  const match = /\b(18|19|20|21)\d{2}\b/.exec(value);
  if (!match) {
    return null;
  }
  const year = Number(match[0]);
  return year >= 1800 && year <= 2200 ? year : null;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function asArray(value: unknown): unknown[] {
  if (value === undefined || value === null) {
    return [];
  }
  return Array.isArray(value) ? value : [value];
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

const DBLP_ENTRY_TYPES = new Set([
  "article",
  "inproceedings",
  "proceedings",
  "book",
  "incollection",
  "phdthesis",
  "mastersthesis",
  "www"
]);

export class ImportError extends Error {
  constructor(message: string, readonly status = 502) {
    super(message);
  }
}
