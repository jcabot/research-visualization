import { decodeBibtexText, isValidOptionalHttpUrl, orcidId } from "@research-vis/schema";
import type { Publication, VisualizationData } from "@research-vis/schema";

export function researcherLinks(researcher: VisualizationData["researcher"]) {
  const links: { label: string; href: string }[] = [];
  const homepage = researcher.homepage?.trim();
  if (homepage && isValidOptionalHttpUrl(homepage)) {
    links.push({ label: "Homepage", href: new URL(homepage).href });
  }
  const id = orcidId(researcher.orcid ?? "");
  if (id) links.push({ label: "ORCID " + id, href: "https://orcid.org/" + id });
  return links;
}

export type MapPaper = {
  id: number;
  title: string;
  authors: string;
  year: number;
  venue?: string;
  pages?: number;
  kind: "Book" | "Journal" | "Conference" | "Minor";
  format: string;
  refs: number[];
  bibtex: string;
  keywords: string;
  pdf_url?: string;
  download_stem: string;
};

export function toMapPapers({ publications, citationEdges }: VisualizationData): MapPaper[] {
  const ids = new Map(publications.map((paper, index) => [paper.id, index]));
  const references = publications.map(() => new Set<number>());
  for (const edge of citationEdges) {
    const citing = ids.get(edge.source_publication_id);
    const cited = ids.get(edge.target_publication_id);
    if (citing !== undefined && cited !== undefined && citing !== cited) references[citing].add(cited);
  }

  return publications.map((paper, id) => {
    const key = (paper.bibtex_key ?? paper.id).replace(/[^A-Za-z0-9_-]+/g, "-").slice(0, 70) || "publication";
    return {
      id,
      title: paper.title,
      authors: paper.authors.map(decodeBibtexText).join(" and "),
      year: paper.year,
      venue: paper.venue,
      pages: paper.page_count,
      ...publicationKind(paper),
      refs: [...references[id]].sort((left, right) => left - right),
      bibtex: paper.bibtex ?? generateBibtex(paper, paper.bibtex_key ?? key),
      keywords: paper.keywords.map((keyword) => keyword.label).join(", "),
      pdf_url: paper.files.pdf,
      download_stem: key
    };
  });
}

function publicationKind(paper: Publication): Pick<MapPaper, "kind" | "format"> {
  const subtype = paper.subtype?.trim().toLowerCase();
  if (subtype === "workshop") return { kind: "Minor", format: "Workshop" };
  if (subtype === "demo") return { kind: "Minor", format: "Demo" };
  if (subtype === "other") return { kind: "Minor", format: "Other publication" };
  if (paper.type === "book") return { kind: "Book", format: "Book" };
  if (paper.type === "journal") return { kind: "Journal", format: "Journal" };
  if (paper.type === "conference") {
    return paper.page_count !== undefined && paper.page_count <= 4
      ? { kind: "Minor", format: "Short conference paper" }
      : { kind: "Conference", format: "Conference" };
  }
  return { kind: "Minor", format: paper.subtype || "Other publication" };
}

function generateBibtex(paper: Publication, key: string): string {
  const type = paper.type === "book" ? "book" : paper.type === "journal" ? "article"
    : paper.type === "conference" ? "inproceedings" : "misc";
  const venueField = type === "article" ? "journal" : type === "book" ? "publisher" : "booktitle";
  const fields = {
    title: paper.title,
    author: paper.authors.join(" and "),
    year: String(paper.year),
    [venueField]: paper.venue,
    doi: paper.doi
  };
  const entries = Object.entries(fields).flatMap(([name, value]) =>
    value ? [`  ${name} = {${value.replace(/[{}]/g, "")}}`] : []);
  return `@${type}{${key},\n${entries.join(",\n")}\n}\n`;
}
