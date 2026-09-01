import { describe, expect, it } from "vitest";
import type { Publication } from "@research-vis/schema";

import { coauthorFrequency } from "./hooks";

describe("coauthorFrequency", () => {
  it("excludes the researcher and decodes LaTeX in coauthor names", () => {
    const publications = [
      publication({
        authors: ["Cabot, Jordi", "Claris\\'o, Robert", "Garc{\\'i}a, Ana"]
      }),
      publication({
        authors: ["Jordi Cabot", "Claris{\\'o}, Robert"]
      })
    ];

    expect(coauthorFrequency(publications, "Jordi Cabot")).toEqual([
      { name: "Clarisó, Robert", count: 2 },
      { name: "García, Ana", count: 1 }
    ]);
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
    citation_count: 0,
    citing_publications: [],
    cited_publications: [],
    ...overrides
  };
}
