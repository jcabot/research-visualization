import { describe, expect, it } from "vitest";
import type { Publication } from "@research-vis/schema";

import { hasRecoveredPdf } from "./PublicationsTable";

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
