import { execFile } from "node:child_process";
import { createHash } from "node:crypto";

import { load } from "cheerio";
import type { CheerioAPI } from "cheerio";
import { decodeBibtexText, usablePdfWebsites } from "@research-vis/schema";
import type { CitationRecord, Publication } from "@research-vis/schema";

export { decodeBibtexText };

export type MergeResult = {
  publications: Publication[];
  imported: number;
  existing: number;
  duplicates: number;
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

    const totalCitations = parseCitationCount(row.text());
    publications.push({
      id: stablePublicationId(null, title, year),
      title,
      authors,
      year,
      venue: grayLines.eq(1).text().replace(/\s+/g, " ").trim() || undefined,
      type: "unknown",
      subtype: null,
      doi: null,
      citation_count: totalCitations,
      total_citations: totalCitations,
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
    const key = /^@\w+\s*[({]\s*([^,\s]+)\s*,/.exec(entry)?.[1];
    if (!key) continue;
    const fields = new Map<string, string>();
    for (const match of entry.matchAll(/(\w+)\s*=\s*\{((?:[^{}]|\{[^{}]*\})*)\}\s*,?|(\w+)\s*=\s*"([^"]*)"\s*,?/g)) {
      const fieldName = match[1] || match[3];
      if (fieldName) fields.set(fieldName.toLowerCase(), cleanBibtex(match[2] || match[4] || ""));
    }
    const title = fields.get("title");
    const year = parseYear(fields.get("year") ?? "");
    if (!title || year === null) continue;
    const doi = normalizeDoi(fields.get("doi")) ?? null;
    const authors = (fields.get("author") ?? fields.get("editor") ?? "")
      .split(/\s+and\s+/i).map((author) => author.trim()).filter(isPresent);
    const keywords = (fields.get("keywords") ?? "").split(/[,;]/).map((term) => term.trim()).filter(isPresent);
    publications.push({
      id: stablePublicationId(doi, title, year), title, authors, year,
      venue: fields.get("journal") ?? fields.get("journaltitle") ?? fields.get("booktitle") ?? fields.get("publisher"),
      type: bibtexType(entry), subtype: null, doi, citation_count: 0,
      bibtex_key: key, bibtex: `${entry.trim()}\n`, page_count: bibtexPageCount(fields),
      citing_publications: [], cited_publications: [],
      keywords: keywords.map((label) => ({ label, source: "manual", confidence: "high" })),
      funding: [],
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
  const originalIds = new Set(publications.map((publication) => publication.id));

  for (const publication of publications) {
    indexPublication(publication, byDoi, byTitleYear);
  }

  let imported = 0;
  let existingCount = 0;
  let duplicates = 0;
  for (const candidate of incoming) {
    const match = findMatch(candidate, byDoi, byTitleYear);
    if (match) {
      mergeMissingSourceUrls(match, candidate);
      if (originalIds.has(match.id)) {
        existingCount += 1;
      } else {
        duplicates += 1;
      }
      continue;
    }

    const added = structuredClone(candidate);
    publications.push(added);
    indexPublication(added, byDoi, byTitleYear);
    imported += 1;
  }

  return { publications, imported, existing: existingCount, duplicates };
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

export function normalizedTitle(title: string): string {
  return title
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

export function normalizedTitleYear(title: string, year: number): string {
  return `${normalizedTitle(title)}|${year}`;
}

export type PdfLookupWork = { key: string; title: string; doi?: string; authors?: string[] };
export type PdfCandidate = { key: string; url: string };

export async function findPdfCandidates(
  profile: { orcid: string; scholarUrl: string; websites?: string[] },
  works: PdfLookupWork[],
  fetcher: typeof fetch = fetch,
  warnings: string[] = []
): Promise<PdfCandidate[]> {
  const byDoi = new Map<string, string>();
  const byTitle = new Map<string, string>();
  const remember = (title: string, doi: string | null | undefined, url: string | undefined) => {
    if (!url || !isDirectPdfUrl(url)) return;
    const normalized = normalizeDoi(doi?.replace(/\\/g, ""));
    if (normalized && !byDoi.has(normalized)) byDoi.set(normalized, url);
    const label = normalizedTitle(title);
    if (label && !byTitle.has(label)) byTitle.set(label, url);
  };

  if (profile.scholarUrl) {
    try {
      for (const publication of await fetchScholarPublications(profile.scholarUrl, fetcher)) {
        remember(publication.title, publication.doi, publication.sources.pdf);
      }
    } catch {
      warnings.push("The Google Scholar search failed.");
    }
  }
  const orcid = profile.orcid.trim().replace(/^https?:\/\/(?:www\.)?orcid\.org\//i, "");
  if (/^(?:\d{4}-){3}\d{3}[\dX]$/i.test(orcid)) {
    try {
      await rememberOpenAlexPdfs(orcid.toUpperCase(), fetcher, remember);
    } catch {
      warnings.push("OpenAlex could not complete the ORCID search.");
    }
  }

  const handles = new Map<string, string>();
  const dois = [...new Set(works.map(work => normalizeDoi(work.doi?.replace(/\\/g, "")))
    .filter((doi): doi is string => !!doi && /^10\.\d+\/[^,|\s]+$/.test(doi) && !byDoi.has(doi)))];
  for (let i = 0; i < dois.length; i += 25) {
    const url = new URL("https://api.openalex.org/works");
    url.searchParams.set("filter", "doi:" + dois.slice(i, i + 25).join("|"));
    url.searchParams.set("select", "doi,locations");
    try {
      const response = await fetchUpstream(url, fetcher, "OpenAlex", "application/json");
      const data = await response.json() as { results: { doi: string; locations: { pdf_url?: string; landing_page_url?: string }[] }[] };
      for (const work of data.results) {
        const doi = normalizeDoi(work.doi);
        if (!doi || !dois.includes(doi)) continue;
        for (const location of work.locations ?? []) {
          remember("", doi, location.pdf_url);
          const handle = location.landing_page_url?.match(/^https?:\/\/hdl\.handle\.net\/(\d+\/\d+)$/i);
          if (handle && !handles.has(doi)) handles.set(doi, handle[1]);
        }
      }
    } catch {
      warnings.push("OpenAlex could not complete the DOI search.");
      break;
    }
  }
  const pendingHandles = [...handles].filter(([doi]) => !byDoi.has(doi) || byDoi.get(doi)?.startsWith("https://link.springer.com/")).slice(0, 20);
  for (let i = 0; i < pendingHandles.length; i += 4) {
    await Promise.all(pendingHandles.slice(i, i + 4).map(async ([doi, handle]) => {
      try {
        const response = await fetchUpstream(new URL("https://hdl.handle.net/" + handle), fetcher, "Repository", "text/html", 10000);
        const $ = load(await response.text());
        const page = new URL(response.url);
        const href = $('meta[name="citation_pdf_url"]').attr("content");
        const title = $('meta[name="citation_title"]').attr("content") ?? $("title").text();
        const matches = works.some(work => normalizeDoi(work.doi?.replace(/\\/g, "")) === doi
          && normalizedTitle(work.title) === normalizedTitle(title));
        const pdf = href && matches ? resolveSiteLink(href, page, page)?.href : undefined;
        if (pdf && isDirectPdfUrl(pdf)) byDoi.set(doi, pdf);
      } catch {
        // A repository landing page is optional. Continue with the remaining sources.
      }
    }));
  }
  const found = new Map<string, string>();
  for (const work of works) {
    const url = byDoi.get(normalizeDoi(work.doi?.replace(/\\/g, "")) ?? "") ?? byTitle.get(normalizedTitle(work.title));
    if (url) found.set(work.key, url);
  }
  let missing = works.filter((work) => !found.has(work.key));
  const websites = acceptedWebsites(profile.websites ?? []);
  if (missing.length && websites.length) {
    try {
      for (const candidate of await findWebsitePdfs(websites, missing, fetcher)) {
        if (!found.has(candidate.key)) found.set(candidate.key, candidate.url);
      }
    } catch {
      warnings.push("The website search failed.");
    }
    missing = missing.filter((work) => !found.has(work.key));
  }
  if (missing.length) {
    try {
      for (const candidate of await findArxivPdfs(missing, fetcher)) found.set(candidate.key, candidate.url);
    } catch (error) {
      const reason = error instanceof ImportError ? error.message : "The arXiv search failed";
      warnings.push(reason + ". Retry recovery later to check the remaining papers.");

    }
  }
  return works.flatMap((work) => {
    const url = found.get(work.key);
    return url ? [{ key: work.key, url }] : [];
  });
}

const maxWebsitePages = 6;
const websiteTimeoutMs = 8_000;

function acceptedWebsites(values: readonly string[]): string[] {
  const websites: string[] = [];
  for (const value of values) {
    for (const website of usablePdfWebsites(value)) {
      if (!websites.includes(website)) websites.push(website);
      if (websites.length === 5) return websites;
    }
  }
  return websites;
}

async function findWebsitePdfs(websites: readonly string[], works: PdfLookupWork[], fetcher: typeof fetch): Promise<PdfCandidate[]> {
  const links = await collectWebsitePdfLinks(websites, fetcher);
  const candidates = new Map<string, { score: number; works: PdfLookupWork[] }>();
  const found: PdfCandidate[] = [];
  for (const work of works) {
    const title = comparableName(work.title);
    if (!title) continue;
    const match = links.find((link) => link.names.some((name) => name === title));
    if (match) {
      found.push({ key: work.key, url: match.url });
      continue;
    }
    const words = title.split(" ").filter(word => word.length >= 4);
    for (const link of links) {
      const label = link.names.join(" ");
      const hits = words.filter(word => label.includes(word.replace(/s$/, "")));
      if (new Set(hits).size < 2) continue;
      const group = candidates.get(link.url) ?? { score: 0, works: [] };
      const score = new Set(hits).size / Math.max(1, new Set(label.split(" ")).size);
      group.score = Math.max(group.score, score);
      group.works.push(work);
      candidates.set(link.url, group);
    }
  }
  // Short filenames and captions suggest candidates, but are never proof of a match.
  const ranked = [...candidates].sort((a, b) => b[1].score - a[1].score);
  for (const [url, { works: group }] of ranked.slice(0, 12)) {
    if (group.every(work => found.some(item => item.key === work.key))) continue;
    try {
      const text = await firstPageText(await fetchPublicationPdf(url, fetcher));
      const header = normalizedTitle(text).replace(/ /g, "");
      for (const work of group) {
        const title = normalizedTitle(work.title).replace(/ /g, "");
        const offset = header.indexOf(title);
        if (title.length < 15 || offset < 0 || offset > 180) continue;
        const authors = surnames(work.authors ?? []);
        if (authors.size && ![...authors].some(name => header.includes(name.replace(/ /g, "")))) continue;
        if (!found.some(item => item.key === work.key)) found.push({ key: work.key, url });
      }
    } catch {
      // Ignore unreadable documents without losing other verified matches.
    }
  }
  return found;
}

export function firstPageText(bytes: Uint8Array, signal?: AbortSignal): Promise<string> {
  const python = process.env.PUBLICATION_MAP_PYTHON ?? (process.platform === "win32" ? "python" : "python3");
  const script = "import sys,io,pypdf; print(pypdf.PdfReader(io.BytesIO(sys.stdin.buffer.read())).pages[0].extract_text()[:1500])";
  return new Promise((resolve, reject) => {
    const child = execFile(python, ["-X", "utf8", "-c", script], { timeout: 8000, windowsHide: true, signal },
      (error, stdout) => error ? reject(error) : resolve(stdout));
    child.stdin?.on("error", reject);
    child.stdin?.end(bytes);
  });
}

async function wordpressPdfs(site: URL, fetcher: typeof fetch): Promise<SitePdfLink[]> {
  const links: SitePdfLink[] = [];
  for (let page = 1; page <= 5; page++) {
    const url = new URL("/wp-json/wp/v2/media", site);
    url.search = new URLSearchParams({ mime_type: "application/pdf", per_page: "100", page: String(page),
      _fields: "source_url,title,caption" }).toString();
    try {
      const response = await fetchUpstream(url, fetcher, "Media library", "application/json", websiteTimeoutMs);
      const items = await response.json() as { source_url: string; title?: { rendered: string }; caption?: { rendered: string } }[];
      for (const item of items) {
        const target = resolveSiteLink(item.source_url, site, site);
        const pdf = target && directPdfUrl(target);
        if (!target || !pdf) continue;
        const labels = [fileLabel(target), item.title?.rendered, item.caption?.rendered];
        links.push({ url: pdf, names: labels.map(label => comparableName(load(label ?? "").text())).filter(Boolean) });
      }
      if (page >= Number(response.headers.get("x-wp-totalpages") ?? 1)) break;
    } catch {
      break;
    }
  }
  return links;
}

type SitePdfLink = { url: string; names: string[] };

async function collectWebsitePdfLinks(websites: readonly string[], fetcher: typeof fetch): Promise<SitePdfLink[]> {
  const found: SitePdfLink[] = [];
  const seenPages = new Set<string>();
  for (const website of websites) {
    const start = websiteUrl(website);
    if (!start) continue;
    const queue: { url: URL; depth: number; priority: number }[] = [{ url: start, depth: 0, priority: 0 }];
    let pages = 0;
    while (queue.length > 0 && pages < maxWebsitePages) {
      queue.sort((left, right) => left.priority - right.priority || left.depth - right.depth);
      const next = queue.shift();
      if (!next) break;
      const pageKey = `${next.url.origin}${next.url.pathname}`;
      if (seenPages.has(pageKey)) continue;
      seenPages.add(pageKey);
      pages += 1;
      const html = await readWebsiteHtml(next.url, fetcher);
      if (!html) continue;
      const $ = load(html);
      if (next.depth === 0 && /wp-content\/|wp-json\//i.test(html)) {
        found.push(...await wordpressPdfs(start, fetcher));
      }
      const follow: { url: URL; priority: number }[] = [];
      $("a[href]").each((_, element) => {
        const href = $(element).attr("href");
        if (!href) return;
        const target = resolveSiteLink(href, next.url, start);
        if (!target) return;
        const pdf = directPdfUrl(target);
        if (pdf) {
          const names = [comparableName(fileLabel(target)), comparableName($(element).text())].filter((name) => name.length > 0);
          if (names.length > 0) found.push({ url: pdf, names });
          return;
        }
        if (next.depth === 0 && isPageLink(target)) follow.push({ url: target, priority: pagePriority(target, $(element).text()) });
      });
      if (next.depth === 0) {
        const seenFollow = new Set<string>();
        for (const item of follow) {
          const key = `${item.url.origin}${item.url.pathname}`;
          if (seenFollow.has(key) || seenPages.has(key)) continue;
          seenFollow.add(key);
          queue.push({ url: item.url, depth: 1, priority: item.priority });
        }
      }
    }
  }
  return found;
}

function websiteUrl(value: string): URL | undefined {
  const [website] = usablePdfWebsites(value);
  if (!website) return undefined;
  try {
    return new URL(website);
  } catch {
    return undefined;
  }
}

function resolveSiteLink(href: string, page: URL, site: URL): URL | undefined {
  const trimmed = href.trim();
  if (!trimmed || /^(?:mailto|javascript|data):/i.test(trimmed)) return undefined;
  let target: URL;
  try {
    target = new URL(trimmed, page);
  } catch {
    return undefined;
  }
  if ((target.protocol !== "http:" && target.protocol !== "https:") || target.username || target.password) return undefined;
  target.hash = "";
  if (!onWebsite(site, target)) return undefined;
  return target;
}

function onWebsite(site: URL, target: URL): boolean {
  const allowed = hostKey(site.hostname);
  const host = hostKey(target.hostname);
  return Boolean(allowed) && (host === allowed || host.endsWith(`.${allowed}`));
}

function hostKey(hostname: string): string {
  return hostname.toLowerCase().replace(/\.$/, "").replace(/^www\./, "");
}

function directPdfUrl(url: URL): string | undefined {
  const https = new URL(url.href);
  if (https.protocol === "http:") https.protocol = "https:";
  return isDirectPdfUrl(https.href) ? https.href : undefined;
}

function fileLabel(url: URL): string {
  const last = url.pathname.split("/").pop() ?? "";
  let decoded = last;
  try {
    decoded = decodeURIComponent(last);
  } catch {
    decoded = last;
  }
  return decoded.replace(/\.pdf$/i, "");
}

function comparableName(value: string): string {
  return normalizedTitle(value).replace(/\bpdf\b/g, " ").replace(/\s+/g, " ").trim();
}

function isPageLink(url: URL): boolean {
  if (isDirectPdfUrl(url.href) || directPdfUrl(url)) return false;
  return !/\.(?:png|jpe?g|gif|svg|webp|zip|css|js|xml|json|mp[34]|wav)$/i.test(url.pathname);
}

function pagePriority(url: URL, text: string): number {
  const haystack = `${url.pathname} ${text}`.toLowerCase();
  if (/publication|paper|preprint|\bpdf\b|download/.test(haystack)) return 0;
  if (/blog|writing|\bcv\b|vita|research/.test(haystack)) return 1;
  return 2;
}

async function readWebsiteHtml(url: URL, fetcher: typeof fetch): Promise<string | undefined> {
  try {
    const response = await fetchUpstream(url, fetcher, "Website", "text/html", websiteTimeoutMs);
    const type = response.headers.get("content-type") ?? "";
    if (type && !/html|xml|text\/plain/i.test(type)) return undefined;
    const html = await response.text();
    return html.length > 1_000_000 ? html.slice(0, 1_000_000) : html;
  } catch {
    return undefined;
  }
}

const arxivBatchSize = 8;
const arxivPauseMs = 3_000;

async function findArxivPdfs(works: PdfLookupWork[], fetcher: typeof fetch): Promise<PdfCandidate[]> {
  const pending = works.filter((work) => normalizedTitle(work.title) && surnames(work.authors ?? []).size > 0);
  const found: PdfCandidate[] = [];
  for (let index = 0; index < pending.length; index += arxivBatchSize) {
    if (index > 0) await new Promise((resolve) => setTimeout(resolve, arxivPauseMs));
    const batch = pending.slice(index, index + arxivBatchSize);
    const entries = await searchArxiv(batch.map((work) => work.title), fetcher);
    for (const work of batch) {
      const match = entries.find((entry) => samePaper(work, entry));
      if (match) found.push({ key: work.key, url: match.pdf });
    }
  }
  return found;
}

type ArxivHit = { title: string; authors: string[]; pdf: string };

async function searchArxiv(titles: string[], fetcher: typeof fetch): Promise<ArxivHit[]> {
  const phrases = titles.map((title) => title.replace(/["\\]/g, " ").replace(/\s+/g, " ").trim()).filter(Boolean);
  if (!phrases.length) return [];
  const url = new URL("https://export.arxiv.org/api/query");
  url.searchParams.set("search_query", phrases.map((title) => `ti:"${title}"`).join(" OR "));
  url.searchParams.set("start", "0");
  url.searchParams.set("max_results", String(Math.min(50, phrases.length * 3)));
  const response = await fetchUpstream(url, fetcher, "arXiv", "application/atom+xml");
  const $ = load(await response.text(), { xmlMode: true });
  const hits: ArxivHit[] = [];
  $("entry").each((_, element) => {
    const entry = $(element);
    const pdf = arxivPdfUrl(entry.children("link").filter((_, link) => {
      const item = $(link);
      return item.attr("title") === "pdf" || item.attr("type") === "application/pdf";
    }).first().attr("href"));
    const title = entry.children("title").text();
    if (!pdf || !normalizedTitle(title)) return;
    hits.push({
      title,
      authors: entry.children("author").map((_, author) => $(author).children("name").text()).get(),
      pdf
    });
  });
  return hits;
}

function arxivPdfUrl(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const upgraded = value.trim().replace(/^http:\/\/((?:export\.)?arxiv\.org)\//i, "https://$1/");
  return isDirectPdfUrl(upgraded) ? upgraded : undefined;
}

function samePaper(work: PdfLookupWork, entry: ArxivHit): boolean {
  if (normalizedTitle(work.title) !== normalizedTitle(entry.title)) return false;
  const left = surnames(work.authors ?? []);
  const right = surnames(entry.authors);
  if (left.size === 0 || left.size !== right.size) return false;
  for (const name of left) if (!right.has(name)) return false;
  return true;
}

function surnames(names: readonly string[]): Set<string> {
  const result = new Set<string>();
  for (const name of names) {
    const normalized = name.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z\s,]/g, " ").replace(/\s+/g, " ").trim();
    if (!normalized) continue;
    const comma = normalized.indexOf(",");
    const surname = (comma >= 0 ? normalized.slice(0, comma) : normalized.split(" ").at(-1) ?? "").trim();
    if (surname) result.add(surname);
  }
  return result;
}

async function rememberOpenAlexPdfs(
  orcid: string,
  fetcher: typeof fetch,
  remember: (title: string, doi: string | undefined, url: string | undefined) => void
): Promise<void> {
  for (let page = 1; page <= 5; page += 1) {
    const url = new URL("https://api.openalex.org/works");
    url.searchParams.set("filter", `authorships.author.orcid:https://orcid.org/${orcid}`);
    url.searchParams.set("per-page", "200");
    url.searchParams.set("page", String(page));
    url.searchParams.set("mailto", "research-atlas@example.com");
    const response = await fetchUpstream(url, fetcher, "OpenAlex", "application/json");
    const body = await response.json() as { results?: unknown };
    if (!Array.isArray(body.results)) return;
    for (const item of body.results) {
      if (!item || typeof item !== "object") continue;
      const record = item as {
        display_name?: unknown;
        doi?: unknown;
        best_oa_location?: { pdf_url?: unknown } | null;
        open_access?: { oa_url?: unknown } | null;
      };
      const pdf = typeof record.best_oa_location?.pdf_url === "string"
        ? record.best_oa_location.pdf_url
        : typeof record.open_access?.oa_url === "string" ? record.open_access.oa_url : undefined;
      remember(
        typeof record.display_name === "string" ? record.display_name : "",
        typeof record.doi === "string" ? record.doi : undefined,
        pdf
      );
    }
    if (body.results.length < 200) break;
  }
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
  existing.bibtex_key ??= incoming.bibtex_key;
  existing.bibtex ??= incoming.bibtex;
  existing.page_count ??= incoming.page_count;
  if (existing.total_citations === undefined) existing.total_citations = incoming.total_citations;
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

function cleanBibtex(value: string): string {
  return decodeBibtexText(value);
}

function bibtexPageCount(fields: Map<string, string>): number | undefined {
  const explicit = fields.get("numpages");
  if (explicit && /^[1-9]\d*$/.test(explicit)) {
    const count = Number(explicit);
    if (Number.isSafeInteger(count)) return count;
  }
  const range = /^(\d+)\s*[-–—]+\s*(\d+)$/.exec(fields.get("pages") ?? "");
  if (!range) return undefined;
  const count = Number(range[2]) - Number(range[1]) + 1;
  return Number.isSafeInteger(count) && count > 0 ? count : undefined;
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
    if (url.protocol !== "https:" || url.username || url.password) return false;
    if (/\.pdf$/i.test(url.pathname) || url.searchParams.get("format")?.toLowerCase() === "pdf") return true;
    if (/\/bitstreams\/[a-f0-9-]{36}\/(download|content)$/i.test(url.pathname)) return true;
    const host = url.hostname.toLowerCase();
    return (host === "arxiv.org" || host === "export.arxiv.org") && /^\/pdf\/[^/]+$/i.test(url.pathname);
  } catch {
    return false;
  }
}

const maxPdfBytes = 25 * 1024 * 1024;

export async function fetchPublicationPdf(value: string, fetcher: typeof fetch = fetch): Promise<Uint8Array> {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new ImportError("PDF link is invalid", 400);
  }
  if (url.protocol !== "https:" || url.username || url.password) {
    throw new ImportError("PDF link must be a public HTTPS URL", 400);
  }
  const response = await fetchUpstream(url, fetcher, "PDF host", "application/pdf");
  let finalUrl: URL;
  try {
    finalUrl = new URL(response.url || url);
  } catch {
    throw new ImportError("PDF link is invalid", 400);
  }
  if (finalUrl.protocol !== "https:" || finalUrl.username || finalUrl.password) {
    throw new ImportError("PDF link must be a public HTTPS URL", 400);
  }
  const declared = Number(response.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > maxPdfBytes) {
    throw new ImportError("PDF is larger than 25 MB", 413);
  }
  const bytes = new Uint8Array(await response.arrayBuffer());
  const header = new TextDecoder().decode(bytes.subarray(0, 1024));
  if (bytes.byteLength > maxPdfBytes || !header.includes("%PDF-")) {
    throw new ImportError("The link did not return a PDF", 400);
  }
  return bytes;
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
  accept: string,
  timeoutMs = 20_000
): Promise<Response> {
  let response: Response;
  try {
    response = await fetcher(url, {
      headers: {
        accept,
        "user-agent": "ResearchVisualization/0.1 (+profile import)"
      },
      redirect: "follow",
      signal: AbortSignal.timeout(timeoutMs)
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
