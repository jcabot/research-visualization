import { createContext, useContext } from "react";
import type { CitationGraph, PackageManifest, PackageValidationResult, Publication, ResearcherDataset } from "@research-vis/schema";

export type ViewId = "dashboard" | "publications" | "timeline" | "keywords" | "graph";

export type Filters = {
  years: number[];
  types: string[];
  venues: string[];
  keywords: string[];
  funders: string[];
  pdfStatuses: string[];
};

export const emptyFilters: Filters = {
  years: [],
  types: [],
  venues: [],
  keywords: [],
  funders: [],
  pdfStatuses: [],
};

export type PackageData = {
  manifest: PackageManifest;
  dataset: ResearcherDataset;
  graph: CitationGraph;
  validation: PackageValidationResult;
};

export type AppState = {
  data: PackageData;
  filters: Filters;
  activeView: ViewId;
  selectedPublicationId: string | null;
};

export type AppActions = {
  setFilters: (filters: Filters) => void;
  setActiveView: (view: ViewId) => void;
  selectPublication: (id: string | null) => void;
  toggleFilterValue: (facet: keyof Filters, value: string | number) => void;
};

export type AppContextValue = AppState & AppActions;

export const AppContext = createContext<AppContextValue | null>(null);

export function useAppContext(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useAppContext must be used within AppContext.Provider");
  return ctx;
}

export function applyFilters(publications: Publication[], filters: Filters): Publication[] {
  return publications.filter((pub) => {
    if (filters.years.length > 0 && !filters.years.includes(pub.year)) return false;
    if (filters.types.length > 0 && !filters.types.includes(pub.type)) return false;
    if (filters.venues.length > 0 && !filters.venues.includes(pub.venue ?? "")) return false;
    if (filters.keywords.length > 0) {
      const pubKeywords = pub.keywords.map((k) => k.label);
      if (!filters.keywords.some((k) => pubKeywords.includes(k))) return false;
    }
    if (filters.funders.length > 0) {
      const pubFunders = pub.funding.map((f) => f.project_name);
      if (!filters.funders.some((f) => pubFunders.includes(f))) return false;
    }
    if (filters.pdfStatuses.length > 0 && !filters.pdfStatuses.includes(pub.statuses?.pdf ?? "missing")) return false;
    return true;
  });
}
