import { describe, expect, it } from "vitest";
import { isValidOrcid, isValidOptionalHttpUrl, isValidScholarProfileUrl, readPdfWebsites, usablePdfWebsites } from "../src/profile";
import { workspaceSchema } from "../src/workspace";

describe("workspaceSchema", () => {
  it("reads older workspaces and retains publication funding", () => {
    const workspace = workspaceSchema.parse({
      profile: {
        name: "Ada",
        dblpUrl: "https://dblp.org/pid/18/948",
        scholarUrl: "https://scholar.google.com/citations?user=abc",
        orcid: "",
        homepage: ""
      },
      publications: [{
        id: "notes",
        title: "Notes",
        authors: ["Ada Lovelace"],
        year: 1843,
        type: "journal",
        funding: [{ project_name: "Analytical Engine", confidence: "high" }]
      }],
      fundingRecords: [{ project_name: "Legacy workspace record", confidence: "low" }],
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
    expect(workspace.publications[0].funding).toEqual([
      { project_name: "Analytical Engine", confidence: "high" }
    ]);
    expect(workspace).not.toHaveProperty("stages");
    expect(workspace).not.toHaveProperty("reviewIssues");
    expect(workspace).not.toHaveProperty("fundingRecords");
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

  it("reads up to five website addresses", () => {
    expect(readPdfWebsites("")).toEqual({ websites: [], error: null });
    expect(readPdfWebsites("https://example.com/papers\nhttp://blog.example.com")).toEqual({
      websites: ["https://example.com/papers", "http://blog.example.com/"],
      error: null
    });
    expect(readPdfWebsites("https://example.com\nhttps://example.com/").websites).toEqual(["https://example.com/"]);
    expect(readPdfWebsites("notaurl").error).toBeTruthy();
    expect(readPdfWebsites("https://user:pass@example.com").error).toBeTruthy();
    expect(readPdfWebsites("javascript:alert(1)").error).toBeTruthy();
    const many = Array.from({ length: 6 }, (_, index) => `https://example.com/${index}`).join("\n");
    expect(readPdfWebsites(many).error).toBeTruthy();
    expect(usablePdfWebsites("https://example.com/papers\nnot a url\nhttps://blog.example.com")).toEqual([
      "https://example.com/papers",
      "https://blog.example.com/"
    ]);
  });
});
