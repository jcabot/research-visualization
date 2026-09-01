import { useMemo } from "react";
import { decodeBibtexText, isSameAuthor } from "@research-vis/schema";
import type { CitationGraph, Publication } from "@research-vis/schema";

export function useIncomingCounts(edges: CitationGraph["edges"]): Map<string, number> {
  return useMemo(() => {
    const counts = new Map<string, number>();
    for (const edge of edges) {
      counts.set(edge.target_publication_id, (counts.get(edge.target_publication_id) ?? 0) + 1);
    }
    return counts;
  }, [edges]);
}

export function useOutgoingCounts(edges: CitationGraph["edges"]): Map<string, number> {
  return useMemo(() => {
    const counts = new Map<string, number>();
    for (const edge of edges) {
      counts.set(edge.source_publication_id, (counts.get(edge.source_publication_id) ?? 0) + 1);
    }
    return counts;
  }, [edges]);
}

export function useKeywordFrequency(publications: Publication[]): { label: string; count: number }[] {
  return useMemo(() => {
    const freq = new Map<string, number>();
    for (const pub of publications) {
      for (const kw of pub.keywords) {
        freq.set(kw.label, (freq.get(kw.label) ?? 0) + 1);
      }
    }
    return [...freq.entries()]
      .map(([label, count]) => ({ label, count }))
      .sort((a, b) => b.count - a.count);
  }, [publications]);
}

export function coauthorFrequency(publications: Publication[], researcherName: string): { name: string; count: number }[] {
  const freq = new Map<string, number>();
  for (const pub of publications) {
    for (const author of pub.authors) {
      const name = decodeBibtexText(author);
      if (isSameAuthor(name, researcherName)) {
        continue;
      }
      freq.set(name, (freq.get(name) ?? 0) + 1);
    }
  }
  return [...freq.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count);
}

export function useCoauthorFrequency(publications: Publication[], researcherName: string): { name: string; count: number }[] {
  return useMemo(
    () => coauthorFrequency(publications, researcherName),
    [publications, researcherName]
  );
}

export function usePublicationsByYear(publications: Publication[]): { year: number; count: number }[] {
  return useMemo(() => {
    const yearMap = new Map<number, number>();
    for (const pub of publications) {
      yearMap.set(pub.year, (yearMap.get(pub.year) ?? 0) + 1);
    }
    return [...yearMap.entries()]
      .map(([year, count]) => ({ year, count }))
      .sort((a, b) => a.year - b.year);
  }, [publications]);
}

export function usePublicationsByType(publications: Publication[]): { type: string; count: number }[] {
  return useMemo(() => {
    const typeMap = new Map<string, number>();
    for (const pub of publications) {
      typeMap.set(pub.type, (typeMap.get(pub.type) ?? 0) + 1);
    }
    return [...typeMap.entries()]
      .map(([type, count]) => ({ type, count }))
      .sort((a, b) => b.count - a.count);
  }, [publications]);
}
