import { describe, expect, it } from "vitest";
import { validatePackageData } from "../src/validation";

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
});
