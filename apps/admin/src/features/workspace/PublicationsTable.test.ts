import { describe, expect, it } from "vitest";
import type { Publication } from "@research-vis/schema";

import { citesCount, hasRecoveredPdf, sortPublications } from "./PublicationsTable";

describe("hasRecoveredPdf", () => {
  it("treats uploaded files as recovered and source-only URLs as not recovered", () => {
    const uploaded = publication({
      files: { pdf: "/api/workspace/publications/pub/pdf" },
      statuses: { metadata: "ok", pdf: "uploaded" }
    });
    const linkedOnly = publication({
      sources: { pdf: "https://example.org/paper.pdf" },
      statuses: { metadata: "ok", pdf: "found" }
    });

    expect(hasRecoveredPdf(uploaded)).toBe(true);
    expect(hasRecoveredPdf(linkedOnly)).toBe(false);
  });
});

describe("sortPublications", () => {
  it("sorts numeric and text columns in either direction", () => {
    const older = publication({
      id: "a",
      title: "Beta",
      year: 2020,
      citation_count: 3,
      cited_publications: [{ title: "One", authors: ["Ada"], year: 2010 }]
    });
    const newer = publication({
      id: "b",
      title: "Alpha",
      year: 2024,
      citation_count: 1,
      cited_publications: [
        { title: "One", authors: ["Ada"], year: 2010 },
        { title: "Two", authors: ["Alan"], year: 2011 }
      ]
    });

    expect(sortPublications([older, newer], "year", "desc").map((item) => item.id)).toEqual(["b", "a"]);
    expect(sortPublications([older, newer], "year", "asc").map((item) => item.id)).toEqual(["a", "b"]);
    expect(sortPublications([older, newer], "title", "asc").map((item) => item.id)).toEqual(["b", "a"]);
    expect(sortPublications([older, newer], "citation_count", "desc").map((item) => item.id)).toEqual(["a", "b"]);
    expect(sortPublications([older, newer], "cites", "asc").map((item) => item.id)).toEqual(["a", "b"]);
  });

  it("counts outgoing citations from cited_publications", () => {
    const paper = publication({
      cited_publications: [
        { title: "Ref A", authors: ["Ada"], year: 2010 },
        { title: "Ref B", authors: ["Alan"], year: 2012 }
      ]
    });
    expect(citesCount(paper)).toBe(2);
  });
});

function publication(overrides: Partial<Publication>): Publication {
  return {
    id: "pub",
    title: "Title",
    authors: ["Author"],
    year: 2024,
    type: "journal",
    subtype: null,
    doi: null,
    keywords: [],
    funding: [],
    sources: {},
    files: {},
    statuses: { metadata: "ok" },
    ...overrides,
    citation_count: overrides.citation_count ?? 0,
    citing_publications: overrides.citing_publications ?? [],
    cited_publications: overrides.cited_publications ?? []
  };
}
