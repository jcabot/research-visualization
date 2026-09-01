import { describe, expect, it } from "vitest";
import { isValidOrcid, isValidOptionalHttpUrl, isValidScholarProfileUrl } from "../src/profile";
import { validatePackageData } from "../src/validation";
import { workspaceSchema } from "../src/workspace";

describe("validatePackageData", () => {
  it("accepts a minimal consistent package", () => {
    const manifest = {
      schema_version: "1.0.0",
      created_at: "2026-05-25T00:00:00Z",
      created_by: "test",
      researcher: { name: "Ada Lovelace" },
      files: {
        workbook: "publications.xlsx",
        dataset: "researcher_dataset.json",
        graph: "citation_graph.json",
        bibtex: "combined.bib"
      },
      counts: { publications: 1, citation_edges: 0, pdfs: 0, review_issues_open: 0 }
    };
    const dataset = {
      schema_version: "1.0.0",
      researcher: { name: "Ada Lovelace" },
      publications: [
        {
          id: "pub_1843_notes",
          title: "Notes",
          authors: ["Ada Lovelace"],
          year: 1843,
          type: "journal"
        }
      ]
    };
    const graph = { schema_version: "1.0.0", edges: [] };

    expect(validatePackageData(manifest, dataset, graph)).toEqual({ ok: true, errors: [] });
  });

  it("strips leftover DBLP fields from stored workspaces", () => {
    const workspace = workspaceSchema.parse({
      profile: {
        name: "Ada",
        dblpUrl: "https://dblp.org/pid/18/948",
        scholarUrl: "https://scholar.google.com/citations?user=abc",
        orcid: "",
        homepage: ""
      },
      publications: [],
      fundingRecords: [],
      citationEdges: [],
      reviewIssues: [],
      stages: {
        profiles: "active",
        collect: "pending",
        review: "pending",
        analyze: "pending",
        export: "pending"
      },
      collectionLog: [],
      collectionStatus: "idle",
      error: null,
      lastImports: {
        dblp: "2026-01-01T00:00:00.000Z",
        scholar: "2026-02-01T00:00:00.000Z"
      }
    });

    expect(workspace.profile).toEqual({
      name: "Ada",
      scholarUrl: "https://scholar.google.com/citations?user=abc",
      orcid: "",
      homepage: ""
    });
    expect(workspace.lastImports).toEqual({
      scholar: "2026-02-01T00:00:00.000Z"
    });
  });
});

describe("profile field helpers", () => {
  it("accepts an empty ORCID or a structurally valid iD", () => {
    expect(isValidOrcid("")).toBe(true);
    expect(isValidOrcid("   ")).toBe(true);
    expect(isValidOrcid("0000-0002-1825-0097")).toBe(true);
    expect(isValidOrcid("https://orcid.org/0000-0002-1825-009X")).toBe(true);
    expect(isValidOrcid("0000-0001")).toBe(false);
    expect(isValidOrcid("abcd-efgh-ijkl-mnop")).toBe(false);
  });

  it("accepts an empty Scholar URL or a public profile URL", () => {
    expect(isValidScholarProfileUrl("")).toBe(true);
    expect(isValidScholarProfileUrl("https://scholar.google.com/citations?user=abc")).toBe(true);
    expect(isValidScholarProfileUrl("https://scholar.google.es/citations?user=abc123&hl=en")).toBe(true);
    expect(isValidScholarProfileUrl("http://scholar.google.com/citations?user=abc")).toBe(false);
    expect(isValidScholarProfileUrl("https://scholar.google.com/citations")).toBe(false);
    expect(isValidScholarProfileUrl("https://example.com/citations?user=abc")).toBe(false);
  });

  it("accepts an empty homepage or an http(s) URL", () => {
    expect(isValidOptionalHttpUrl("")).toBe(true);
    expect(isValidOptionalHttpUrl("https://example.com")).toBe(true);
    expect(isValidOptionalHttpUrl("not a url")).toBe(false);
  });
});
