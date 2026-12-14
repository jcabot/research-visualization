export type LocalPaper = { key: string; title: string; doi?: string; year?: number };

function compact(value: string) {
  return value.normalize("NFKD").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
}

export function matchLocalPdf(text: string, papers: LocalPaper[]): string {
  const dois = new Set((text.toLowerCase().match(/10\.\d{4,9}\/[-._;()/:a-z0-9]+/g) ?? [])
    .map(doi => doi.replace(/[.,;]+$/, "")));
  const header = compact(text);
  const hits = papers.filter(paper => {
    const doi = paper.doi?.toLowerCase().replace(/\\_/g, "_").replace(/^https?:\/\/doi\.org\//, "");
    const title = compact(paper.title);
    const offset = header.indexOf(title);
    return (doi && dois.has(doi)) || (title.length >= 15 && offset >= 0 && offset <= 180);
  });
  return hits.length === 1 ? hits[0].key : "";
}

export function localPdfPath(paper: LocalPaper, used: Set<string>) {
  const title = paper.title.replace(/[<>:"/\\|?*\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim();
  const base = "pdfs/" + (paper.year ?? "Paper") + " - " + Array.from(title || "Untitled").slice(0, 96).join("").replace(/[ .]+$/, "");
  let path = base + ".pdf";
  for (let index = 2; used.has(path.toLowerCase()); index++) path = base + " (" + index + ").pdf";
  used.add(path.toLowerCase());
  return path;
}
