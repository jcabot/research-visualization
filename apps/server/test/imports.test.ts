import { readFile } from "node:fs/promises";

import type { Publication } from "@research-vis/schema";
import { describe, expect, it } from "vitest";

import {
  decodeBibtexText,
  fetchPublicationPdf,
  findPdfCandidates,
  mergePublications,
  normalizeDoi,
  parseBibtex,
  parseScholarHtml,
  validateScholarProfileUrl
} from "../src/imports";

const scholarFixture = new URL("./fixtures/scholar.html", import.meta.url);

describe("profile import parsers", () => {
  it("parses Google Scholar BibTeX exports into editable publications", () => {
    const publications = parseBibtex(`@inproceedings{example,
      title = {A {BibTeX} Paper},
      author = {Smith, Alex and Doe, Jane},
      year = {2024},
      booktitle = {Example Conference},
      doi = {10.1000/EXAMPLE}
    }`, "https://scholar.google.com/citations?user=abc");
    expect(publications[0]).toMatchObject({
      title: "A BibTeX Paper", year: 2024, type: "conference", doi: "10.1000/example",
      authors: ["Smith, Alex", "Doe, Jane"]
    });
  });

  it("decodes LaTeX accents in BibTeX names before stripping braces", () => {
    expect(decodeBibtexText("Marco-Sim{\\'o}")).toBe("Marco-Simó");
    expect(decodeBibtexText("Sim\\'o, Marco")).toBe("Simó, Marco");
    expect(decodeBibtexText("M{\\\"u}ller")).toBe("Müller");
    expect(decodeBibtexText("{\\c{c}}a va")).toBe("ça va");

    const publications = parseBibtex(`@article{simo,
      title = {Accented Names},
      author = {Sim{\\'o}, Marco and M{\\"u}ller, G{\\"u}nther},
      year = {2021},
      journal = {Example}
    }`, "https://scholar.google.com/citations?user=abc");
    expect(publications[0].authors).toEqual(["Simó, Marco", "Müller, Günther"]);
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
    expect(() => validateScholarProfileUrl("http://scholar.google.com/citations?user=abc")).toThrow();
    expect(() => validateScholarProfileUrl("https://scholar.google.com/citations")).toThrow();
    expect(() => validateScholarProfileUrl("https://example.com/citations?user=abc")).toThrow();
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
      sources: { google_scholar: "https://scholar.google.com/citations?user=old" }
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

    const result = mergePublications([existing], [incoming]);

    expect(result).toMatchObject({ imported: 0, existing: 1 });
    expect(result.publications[0]).toMatchObject({
      id: "manual-id",
      title: "Manually corrected title",
      venue: "Manual venue",
      sources: {
        google_scholar: "https://scholar.google.com/citations?user=old",
        google_scholar_detail: "https://scholar.google.com/citations?view_op=view_citation"
      }
    });
  });

  it("deduplicates by normalized title and year", () => {
    const first = publication({
      id: "first",
      title: "Café: A Study!",
      year: 2020,
      sources: { google_scholar: "https://scholar.google.com/citations?user=first" }
    });
    const second = publication({
      id: "second",
      title: "Cafe a study",
      year: 2020,
      sources: {
        google_scholar: "https://scholar.google.com/citations?user=abc",
        pdf: "https://example.org/cafe.pdf"
      }
    });

    const result = mergePublications([first], [second]);

    expect(result).toMatchObject({ imported: 0, existing: 1 });
    expect(result.publications).toHaveLength(1);
    expect(result.publications[0].sources.pdf).toBe("https://example.org/cafe.pdf");
    expect(normalizeDoi("doi: 10.1000/Test.")).toBe("10.1000/test");
  });

  it("counts duplicates inside an empty import separately from already stored papers", () => {
    const first = publication({
      id: "pub-a",
      title: "Same Paper",
      year: 2021,
      doi: "10.1000/same"
    });
    const duplicate = publication({
      id: "pub-b",
      title: "Same Paper",
      year: 2021,
      doi: "10.1000/same"
    });
    const unique = publication({
      id: "pub-c",
      title: "Other Paper",
      year: 2022
    });

    const result = mergePublications([], [first, duplicate, unique]);

    expect(result).toMatchObject({ imported: 2, existing: 0, duplicates: 1 });
    expect(result.publications).toHaveLength(2);
  });

  it("matches open PDFs from a Scholar profile and an ORCID record", async () => {
    const scholarHtml = await readFile(scholarFixture, "utf8");
    const openAlex = {
      results: [{
        display_name: "An Interesting Paper",
        doi: "https://doi.org/10.1000/example",
        best_oa_location: { pdf_url: "https://example.org/interesting.pdf" },
        open_access: { oa_url: "https://example.org/landing" }
      }, {
        display_name: "Archive Copy",
        doi: "https://doi.org/10.1000/archive",
        best_oa_location: { pdf_url: "https://arxiv.org/pdf/2605.02384" },
        open_access: { oa_url: "https://doi.org/10.1000/archive" }
      }],
      meta: { next_cursor: null }
    };
    const fetcher: typeof fetch = async (input) => {
      const url = String(input);
      if (url.includes("scholar.google")) return new Response(scholarHtml, { status: 200 });
      if (url.includes("api.openalex.org")) return new Response(JSON.stringify(openAlex), { status: 200 });
      return new Response("missing", { status: 404 });
    };

    const pdfs = await findPdfCandidates({
      orcid: "0000-0002-1825-0097",
      scholarUrl: "https://scholar.google.com/citations?user=abc"
    }, [
      { key: "scholar-only", title: "Scholar-only Result" },
      { key: "interesting", title: "Different title", doi: "10.1000/EXAMPLE" },
      { key: "archive", title: "Archive Copy" },
      { key: "absent", title: "Not in either source" }
    ], fetcher);

    expect(pdfs).toEqual([
      { key: "scholar-only", url: "https://example.org/scholar-only.pdf" },
      { key: "interesting", url: "https://example.org/interesting.pdf" },
      { key: "archive", url: "https://arxiv.org/pdf/2605.02384" }
    ]);
  });

  it("follows a DOI repository record only for the matching title", async () => {
    const pdf = "https://archive.example/bitstreams/41e605d0-4ecd-417a-a2e6-a89bc9e939bc/download";
    const fetcher: typeof fetch = async input => {
      if (String(input).includes("api.openalex.org")) return Response.json({ results: [
        { doi: "10.1000/book_1", locations: [{ landing_page_url: "http://hdl.handle.net/123/1" }] },
        { doi: "10.1000/book_2", locations: [{ landing_page_url: "http://hdl.handle.net/123/2" }] }
      ] });
      const response = new Response('<title>First paper</title><meta name="citation_pdf_url" content="' + pdf + '">');
      Object.defineProperty(response, "url", { value: "https://archive.example/record" });
      return response;
    };
    expect(await findPdfCandidates({ orcid: "", scholarUrl: "" }, [
      { key: "a", title: "First paper", doi: "10.1000/book\\_1" },
      { key: "b", title: "Another paper", doi: "10.1000/book\\_2" }
    ], fetcher)).toEqual([{ key: "a", url: pdf }]);
  });

  it("checks a saved WordPress media library and ignores off-site files", async () => {
    const fetcher: typeof fetch = async input => String(input).includes("/wp-json/")
      ? Response.json([
        { source_url: "https://elsewhere.example/Study.pdf" },
        { source_url: "https://site.example/short.pdf", caption: { rendered: "<p>Study</p>" } }
      ]) : new Response('<img src="/wp-content/logo.png">');
    expect(await findPdfCandidates({ orcid: "", scholarUrl: "", websites: ["https://site.example/"] },
      [{ key: "a", title: "Study" }], fetcher)).toEqual([{ key: "a", url: "https://site.example/short.pdf" }]);
  });

  it("reports an arXiv timeout separately from a search with no matches", async () => {
    const warnings: string[] = [];
    const result = await findPdfCandidates({ orcid: "", scholarUrl: "" }, [
      { key: "missing", title: "Missing paper", authors: ["Ada Lovelace"] }
    ], async () => { throw new DOMException("Timeout", "TimeoutError"); }, warnings);
    expect(result).toEqual([]);
    expect(warnings[0]).toContain("arXiv timed out");
  });

  it("uses an arXiv version with the same title and authors when no direct PDF exists", async () => {
    const atom = `<?xml version="1.0" encoding="UTF-8"?>
      <feed xmlns="http://www.w3.org/2005/Atom">
        <entry>
          <title>Towards Migrating Neural Network Implementations</title>
          <author><name>Ada Lovelace</name></author>
          <link title="pdf" href="https://arxiv.org/pdf/0000.00000" type="application/pdf"/>
        </entry>
        <entry>
          <title>Towards Migrating Neural Network Implementations</title>
          <author><name>Nadia Daoudi</name></author>
          <author><name>Ivan Alfonso</name></author>
          <author><name>Jordi Cabot</name></author>
          <link title="pdf" href="http://arxiv.org/pdf/2511.02610v2" type="application/pdf"/>
        </entry>
      </feed>`;
    const fetcher: typeof fetch = async (input) => {
      const url = String(input);
      if (url.includes("export.arxiv.org")) return new Response(atom, { status: 200, headers: { "content-type": "application/atom+xml" } });
      return new Response("missing", { status: 404 });
    };
    const pdfs = await findPdfCandidates({ orcid: "", scholarUrl: "" }, [
      { key: "matched", title: "Towards Migrating Neural Network Implementations", authors: ["Nadia Daoudi", "Iván Alfonso", "Jordi Cabot"] },
      { key: "other-authors", title: "Towards Migrating Neural Network Implementations", authors: ["Ada Lovelace", "Grace Hopper"] },
      { key: "no-authors", title: "Towards Migrating Neural Network Implementations" }
    ], fetcher);
    expect(pdfs).toEqual([{ key: "matched", url: "https://arxiv.org/pdf/2511.02610v2" }]);
  });

  it("checks saved websites for a PDF with the same name", async () => {
    const home = `<!doctype html><html><body>
      <a href="/publications">Publications</a>
      <a href="https://evil.example/towards-migrating-neural-network-implementations.pdf">Towards Migrating Neural Network Implementations</a>
    </body></html>`;
    const publications = `<!doctype html><html><body>
      <a href="/files/towards-migrating-neural-network-implementations.pdf">download</a>
      <a href="/files/opaque.pdf">Generating Explainable Domain Models via Attention and Confidence</a>
      <a href="https://cdn.example.com/papers/cross-platform-evaluation.pdf">PDF</a>
      <a href="/files/notes.pdf">Notes</a>
    </body></html>`;
    const atom = `<?xml version="1.0" encoding="UTF-8"?>
      <feed xmlns="http://www.w3.org/2005/Atom">
        <entry>
          <title>Other Paper</title>
          <author><name>Ada Lovelace</name></author>
          <link title="pdf" href="https://arxiv.org/pdf/1111.11111" type="application/pdf"/>
        </entry>
      </feed>`;
    const fetcher: typeof fetch = async (input) => {
      const url = String(input);
      if (url === "http://example.com/home") {
        return new Response(home, { status: 200, headers: { "content-type": "text/html" } });
      }
      if (url === "http://example.com/publications") {
        return new Response(publications, { status: 200, headers: { "content-type": "text/html" } });
      }
      if (url.includes("export.arxiv.org")) {
        return new Response(atom, { status: 200, headers: { "content-type": "application/atom+xml" } });
      }
      return new Response("missing", { status: 404 });
    };
    const pdfs = await findPdfCandidates({
      orcid: "",
      scholarUrl: "",
      websites: ["http://example.com/home", "not a url", "https://user:pass@example.com/secret"]
    }, [
      { key: "filename", title: "Towards Migrating Neural Network Implementations", authors: ["Ada Lovelace"] },
      { key: "link-text", title: "Generating Explainable Domain Models via Attention and Confidence", authors: ["Ada Lovelace"] },
      { key: "subdomain", title: "Cross-platform evaluation", authors: ["Ada Lovelace"] },
      { key: "arxiv-only", title: "Other Paper", authors: ["Ada Lovelace"] },
      { key: "absent", title: "Absent Paper", authors: ["Ada Lovelace"] }
    ], fetcher);
    expect(pdfs).toEqual([
      { key: "filename", url: "https://example.com/files/towards-migrating-neural-network-implementations.pdf" },
      { key: "link-text", url: "https://example.com/files/opaque.pdf" },
      { key: "subdomain", url: "https://cdn.example.com/papers/cross-platform-evaluation.pdf" },
      { key: "arxiv-only", url: "https://arxiv.org/pdf/1111.11111" }
    ]);
  });

  it("checks alternate repository locations by DOI without a profile", async () => {
    const pdfs = await findPdfCandidates({ orcid: "", scholarUrl: "" }, [
      { key: "paper", title: "Paper", doi: "10.1000/EXAMPLE" }
    ], async () => Response.json({ results: [{
      doi: "https://doi.org/10.1000/example",
      locations: [{ pdf_url: null }, { pdf_url: "https://example.org/archive.pdf" }]
    }] }));
    expect(pdfs).toEqual([{ key: "paper", url: "https://example.org/archive.pdf" }]);
  });

  it("downloads a public PDF and rejects a link that is not a PDF", async () => {
    const bytes = new TextEncoder().encode("%PDF-1.4\ntrailer\n%%EOF");
    const fetcher: typeof fetch = async (input) => {
      const url = String(input);
      if (url.endsWith("/paper.pdf")) {
        return new Response(bytes, { status: 200, headers: { "content-type": "application/pdf" } });
      }
      return new Response("<html>not a pdf</html>", { status: 200, headers: { "content-type": "text/html" } });
    };
    const pdf = await fetchPublicationPdf("https://example.org/paper.pdf", fetcher);
    expect(new TextDecoder().decode(pdf)).toContain("%PDF-");
    await expect(fetchPublicationPdf("http://example.org/paper.pdf", fetcher)).rejects.toThrow(/HTTPS/);
    await expect(fetchPublicationPdf("https://example.org/landing", fetcher)).rejects.toThrow(/did not return a PDF/);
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
    ...overrides,
    citation_count: overrides.citation_count ?? 0,
    citing_publications: overrides.citing_publications ?? [],
    cited_publications: overrides.cited_publications ?? []
  };
}
