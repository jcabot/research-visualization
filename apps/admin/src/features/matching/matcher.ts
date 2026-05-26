import type { Publication } from "@research-vis/schema";
import type { ReviewIssue } from "../../store";

export type MatchConfidence = "exact" | "high" | "medium" | "low" | "unmatched";

export type MatchResult = {
  merged: Publication[];
  issues: ReviewIssue[];
  matchLog: string[];
};

export function matchPublications(
  dblpPubs: Publication[],
  scholarPubs: Publication[]
): MatchResult {
  const merged: Publication[] = [];
  const issues: ReviewIssue[] = [];
  const matchLog: string[] = [];
  const usedScholar = new Set<number>();
  let issueIdx = 0;

  for (const dPub of dblpPubs) {
    let bestMatch: { idx: number; confidence: MatchConfidence; sPub: Publication } | null = null;

    for (let i = 0; i < scholarPubs.length; i++) {
      if (usedScholar.has(i)) continue;
      const sPub = scholarPubs[i];
      const confidence = computeConfidence(dPub, sPub);
      if (confidence !== "unmatched") {
        if (!bestMatch || confidenceRank(confidence) > confidenceRank(bestMatch.confidence)) {
          bestMatch = { idx: i, confidence, sPub };
        }
      }
    }

    if (bestMatch) {
      usedScholar.add(bestMatch.idx);
      matchLog.push(`Matched: "${dPub.title}" <-> "${bestMatch.sPub.title}" (${bestMatch.confidence})`);

      const mergedPub = mergePub(dPub, bestMatch.sPub);
      merged.push(mergedPub);

      const fieldIssues = detectInconsistencies(dPub, bestMatch.sPub);
      for (const fi of fieldIssues) {
        issueIdx++;
        issues.push({ ...fi, id: `issue_${issueIdx}`, publicationId: mergedPub.id });
      }
    } else {
      matchLog.push(`DBLP-only: "${dPub.title}"`);
      merged.push(dPub);
    }
  }

  for (let i = 0; i < scholarPubs.length; i++) {
    if (!usedScholar.has(i)) {
      matchLog.push(`Scholar-only: "${scholarPubs[i].title}"`);
      merged.push(scholarPubs[i]);
    }
  }

  return { merged, issues, matchLog };
}

function computeConfidence(a: Publication, b: Publication): MatchConfidence {
  if (a.doi && b.doi && a.doi === b.doi) return "exact";

  const normA = normalizeTitle(a.title);
  const normB = normalizeTitle(b.title);

  if (normA === normB) return "high";

  const similarity = diceCoefficient(normA, normB);
  if (similarity > 0.85 && Math.abs(a.year - b.year) <= 1) return "medium";
  if (similarity > 0.7 && a.year === b.year) return "low";

  return "unmatched";
}

function confidenceRank(c: MatchConfidence): number {
  const ranks: Record<MatchConfidence, number> = { exact: 4, high: 3, medium: 2, low: 1, unmatched: 0 };
  return ranks[c];
}

function mergePub(dblp: Publication, scholar: Publication): Publication {
  return {
    ...dblp,
    sources: {
      ...dblp.sources,
      google_scholar: scholar.sources?.google_scholar,
      google_scholar_detail: scholar.sources?.google_scholar_detail,
    },
    statuses: {
      ...dblp.statuses,
      metadata: "ok",
    },
  };
}

function detectInconsistencies(dblp: Publication, scholar: Publication): Omit<ReviewIssue, "id" | "publicationId">[] {
  const issues: Omit<ReviewIssue, "id" | "publicationId">[] = [];

  if (dblp.year !== scholar.year) {
    issues.push({
      field: "year",
      dblpValue: String(dblp.year),
      scholarValue: String(scholar.year),
      suggestedValue: String(dblp.year),
    });
  }

  if (normalizeTitle(dblp.title) !== normalizeTitle(scholar.title)) {
    issues.push({
      field: "title",
      dblpValue: dblp.title,
      scholarValue: scholar.title,
      suggestedValue: dblp.title,
    });
  }

  const dAuthors = dblp.authors.map((a) => a.toLowerCase()).sort().join("|");
  const sAuthors = scholar.authors.map((a) => a.toLowerCase()).sort().join("|");
  if (dAuthors !== sAuthors) {
    issues.push({
      field: "authors",
      dblpValue: dblp.authors.join("; "),
      scholarValue: scholar.authors.join("; "),
      suggestedValue: dblp.authors.join("; "),
    });
  }

  return issues;
}

export function normalizeTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function bigrams(s: string): Set<string> {
  const set = new Set<string>();
  for (let i = 0; i < s.length - 1; i++) {
    set.add(s.slice(i, i + 2));
  }
  return set;
}

export function diceCoefficient(a: string, b: string): number {
  const biA = bigrams(a);
  const biB = bigrams(b);
  if (biA.size === 0 && biB.size === 0) return 1;
  let intersection = 0;
  for (const bi of biA) {
    if (biB.has(bi)) intersection++;
  }
  return (2 * intersection) / (biA.size + biB.size);
}
