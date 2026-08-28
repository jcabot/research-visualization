import { readFile } from "node:fs/promises";

import type { Publication } from "@research-vis/schema";
import { describe, expect, it } from "vitest";

import {
  mergePublications,
  normalizeDoi,
  parseDblpXml,
  parseScholarHtml,
  validateDblpProfileUrl,
  validateScholarProfileUrl
} from "../src/imports";

const dblpFixture = new URL("./fixtures/dblp.xml", import.meta.url);
const scholarFixture = new URL("./fixtures/scholar.html", import.meta.url);

describe("profile import parsers", () => {
  it("parses DBLP XML including mixed titles, DOI, and direct PDFs", async () => {
    const publications = parseDblpXml(
      await readFile(dblpFixture, "utf8"),
      "https://dblp.org/pid/12/3456"
    );

    expect(publications).toHaveLength(2);
    expect(publications[0]).toMatchObject({
      title: "An Interesting Paper.",
      authors: ["Alex Smith", "Sam Jones"],
      year: 2024,
      type: "journal",
      doi: "10.1234/example.1",
      sources: {
        dblp: "https://dblp.org/rec/journals/example/Smith24",
        pdf: "https://example.org/papers/example.pdf"
      }
    });
  });

  it("parses Scholar profile rows and stable detail/PDF URLs", async () => {
    const publications = parseScholarHtml(
      await readFile(scholarFixture, "utf8"),
      "https://scholar.google.com/citations?user=abc"
    );

    expect(publications).toHaveLength(2);
    expect(publications[1]).toMatchObject({
      title: "Scholar-only Result",
      authors: ["Alex Smith"],
      year: 2022,
      sources: {
        google_scholar: "https://scholar.google.com/citations?user=abc",
        pdf: "https://example.org/scholar-only.pdf"
      }
    });
  });

  it("rejects non-profile and non-HTTPS URLs", () => {
    expect(() => validateDblpProfileUrl("https://example.com/pid/12/3456")).toThrow();
    expect(() => validateScholarProfileUrl("http://scholar.google.com/citations?user=abc")).toThrow();
    expect(() => validateScholarProfileUrl("https://scholar.google.com/citations")).toThrow();
  });
});

describe("incremental merge", () => {
  it("deduplicates by normalized DOI and preserves manual edits", () => {
    const existing = publication({
      id: "manual-id",
      title: "Manually corrected title",
      year: 2024,
      doi: "https://doi.org/10.1234/EXAMPLE.1",
      venue: "Manual venue",
      sources: { dblp: "https://dblp.org/rec/example" }
    });
    const incoming = publication({
      id: "different-id",
      title: "Upstream title",
      year: 2024,
      doi: "10.1234/example.1",
      venue: "Upstream venue",
      sources: {
        google_scholar: "https://scholar.google.com/citations?user=abc",
        google_scholar_detail: "https://scholar.google.com/citations?view_op=view_citation"
      }
    });

    const result = mergePublications([existing], [incoming], "scholar");

    expect(result).toMatchObject({ imported: 0, existing: 1 });
    expect(result.publications[0]).toMatchObject({
      id: "manual-id",
      title: "Manually corrected title",
      venue: "Manual venue",
      sources: {
        dblp: "https://dblp.org/rec/example",
        google_scholar: "https://scholar.google.com/citations?user=abc"
      }
    });
  });

  it("deduplicates across sources by normalized title and year", () => {
    const first = publication({
      id: "first",
      title: "Café: A Study!",
      year: 2020,
      sources: { dblp: "https://dblp.org/rec/first" }
    });
    const second = publication({
      id: "second",
      title: "Cafe a study",
      year: 2020,
      sources: { google_scholar: "https://scholar.google.com/citations?user=abc" }
    });

    const result = mergePublications([first], [second], "scholar");

    expect(result).toMatchObject({ imported: 0, existing: 1 });
    expect(result.publications).toHaveLength(1);
    expect(normalizeDoi("doi: 10.1000/Test.")).toBe("10.1000/test");
  });
});

function publication(overrides: Partial<Publication>): Publication {
  return {
    id: "pub",
    title: "Title",
    authors: ["Author"],
    year: 2024,
    type: "unknown",
    subtype: null,
    doi: null,
    keywords: [],
    funding: [],
    sources: {},
    files: {},
    statuses: { metadata: "ok" },
    ...overrides
  };
}
