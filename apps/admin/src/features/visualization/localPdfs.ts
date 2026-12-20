export type LocalPaper = { key: string; title: string; doi?: string; year?: number };

function compact(value: string) {
  return value.normalize("NFKD").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
}

function exactMatches(text: string, papers: LocalPaper[]) {
  const dois = new Set((text.toLowerCase().match(/10\.\d{4,9}\/[-._;()/:a-z0-9]+/g) ?? [])
    .map(doi => doi.replace(/[.,;]+$/, "")));
  const header = compact(text);
  return papers.filter(paper => {
    const doi = paper.doi?.toLowerCase().replace(/\\_/g, "_").replace(/^https?:\/\/doi\.org\//, "");
    const title = compact(paper.title);
    const offset = header.indexOf(title);
    return (doi && dois.has(doi)) || (title.length >= 15 && offset >= 0 && offset <= 180);
  });
}

// Compare short character sequences so a typo or broken word doesn't discard a title.
function fragments(value: string) {
  const result = new Set<string>();
  for (let i = 0; i + 4 <= value.length; i++) result.add(value.slice(i, i + 4));
  return result;
}

export function matchLocalPdf(text: string, papers: LocalPaper[], filename = "", linked?: ReadonlyMap<string, string>) {
  const hits = exactMatches(text, papers);
  if (hits.length === 1) return { key: hits[0].key, candidates: hits };

  const stem = filename.replace(/\.pdf$/i, "").toLowerCase();
  const header = compact(text).slice(0, 600);
  const name = compact(stem);
  const headerParts = fragments(header);
  const nameParts = fragments(name);
  function score(paper: LocalPaper) {
    if (stem === paper.key.toLowerCase()) return 1;
    const title = compact(paper.title);
    if (title.length < 8) return title && (title === name || header.startsWith(title)) ? 1 : 0;
    const parts = fragments(title);
    let inHeader = 0;
    let inName = 0;
    for (const part of parts) {
      if (headerParts.has(part)) inHeader++;
      if (nameParts.has(part)) inName++;
    }
    return Math.max(inHeader, inName) / parts.size;
  }

  // Keep conflicting direct matches together. Weaker evidence only suggests, never assigns.
  const ranked = (hits.length ? hits : papers)
    .filter(paper => !linked?.has(paper.key))
    .map(paper => ({ paper, score: score(paper) }))
    .sort((a, b) => b.score - a.score);
  const minimum = Math.max(0.55, (ranked[0]?.score ?? 0) - 0.2);
  const candidates = hits.length ? ranked : ranked.filter(item => item.score >= minimum).slice(0, 5);
  return { key: "", candidates: candidates.map(item => item.paper) };
}

export function localPdfPath(paper: LocalPaper, used: Set<string>) {
  const title = paper.title.replace(/[<>:"/\\|?*\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim();
  const base = "pdfs/" + (paper.year ?? "Paper") + " - " + Array.from(title || "Untitled").slice(0, 96).join("").replace(/[ .]+$/, "");
  let path = base + ".pdf";
  for (let index = 2; used.has(path.toLowerCase()); index++) path = base + " (" + index + ").pdf";
  used.add(path.toLowerCase());
  return path;
}
