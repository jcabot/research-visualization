import type { Publication } from "@research-vis/schema";

export function normalizeTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function matchByDoi(a: Publication, b: Publication): boolean {
  if (!a.doi || !b.doi) return false;
  return a.doi.toLowerCase() === b.doi.toLowerCase();
}

export function matchByTitle(a: Publication, b: Publication): boolean {
  return normalizeTitle(a.title) === normalizeTitle(b.title);
}

export function fuzzyTitleMatch(titleA: string, titleB: string): number {
  const tokensA = new Set(normalizeTitle(titleA).split(" ").filter(Boolean));
  const tokensB = new Set(normalizeTitle(titleB).split(" ").filter(Boolean));

  if (tokensA.size === 0 && tokensB.size === 0) return 1;
  if (tokensA.size === 0 || tokensB.size === 0) return 0;

  let intersection = 0;
  for (const t of tokensA) {
    if (tokensB.has(t)) intersection++;
  }

  const union = new Set([...tokensA, ...tokensB]).size;
  return intersection / union;
}

export type MatchCandidate = {
  match: Publication;
  confidence: "high" | "medium" | "low";
  method: string;
};

export function findMatches(
  publication: Publication,
  corpus: Publication[]
): MatchCandidate[] {
  const results: MatchCandidate[] = [];

  for (const candidate of corpus) {
    if (candidate.id === publication.id) continue;

    if (matchByDoi(publication, candidate)) {
      results.push({ match: candidate, confidence: "high", method: "doi" });
      continue;
    }

    if (matchByTitle(publication, candidate)) {
      results.push({ match: candidate, confidence: "high", method: "title" });
      continue;
    }

    const similarity = fuzzyTitleMatch(publication.title, candidate.title);
    if (similarity >= 0.7 && Math.abs(publication.year - candidate.year) <= 1) {
      results.push({
        match: candidate,
        confidence: similarity >= 0.85 ? "medium" : "low",
        method: "fuzzy_title",
      });
    }
  }

  return results.sort((a, b) => {
    const rank = { high: 3, medium: 2, low: 1 };
    return rank[b.confidence] - rank[a.confidence];
  });
}
