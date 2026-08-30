import { useCallback, useState } from "react";
import { BarChart3, BookOpen, Clock, Network, Sparkles } from "lucide-react";
import type { CitationGraph, PackageManifest, ResearcherDataset } from "@research-vis/schema";

import { AppContext, applyFilters, emptyFilters, type Filters, type ViewId } from "./store";
import { CitationGraph as CitationGraphView } from "./views/CitationGraph";
import { Dashboard } from "./views/Dashboard";
import { DetailPanel } from "./views/DetailPanel";
import { FilterSidebar } from "./views/FilterSidebar";
import { KeywordExplorer } from "./views/KeywordExplorer";
import { Publications } from "./views/Publications";
import { Timeline } from "./views/Timeline";

export type VisualizationData = { manifest: PackageManifest; dataset: ResearcherDataset; graph: CitationGraph };

const tabs = [
  { id: "dashboard", label: "Dashboard", icon: BarChart3 },
  { id: "publications", label: "Publications", icon: BookOpen },
  { id: "timeline", label: "Timeline", icon: Clock },
  { id: "keywords", label: "Keywords", icon: Sparkles },
  { id: "graph", label: "Citation Graph", icon: Network }
] satisfies { id: ViewId; label: string; icon: typeof BarChart3 }[];

export function WorkspaceVisualizer({ data }: { data: VisualizationData }) {
  const [activeView, setActiveView] = useState<ViewId>("dashboard");
  const [filters, setFilters] = useState<Filters>(emptyFilters);
  const [selectedPublicationId, selectPublication] = useState<string | null>(null);
  const toggleFilterValue = useCallback((facet: keyof Filters, value: string | number) => {
    setFilters((current) => {
      const values = current[facet] as (string | number)[];
      return { ...current, [facet]: values.includes(value) ? values.filter((item) => item !== value) : [...values, value] };
    });
  }, []);
  const filteredCount = applyFilters(data.dataset.publications, filters).length;
  const hasActiveFilters = Object.values(filters).some((values) => values.length > 0);

  return (
    <AppContext.Provider value={{ data: { ...data, validation: { ok: true, errors: [] } }, filters, activeView, selectedPublicationId, setFilters, setActiveView, selectPublication, toggleFilterValue }}>
      <main className="visualizer-shell embedded-visualizer">
        <header className="visualizer-hero">
          <div><p className="eyebrow">Data visualization</p><h1>{data.manifest.researcher.name}</h1><p className="hero-copy">Interactive exploration of publications, keywords, funding, and citation dependencies.</p></div>
        </header>
        <nav className="view-tabs" aria-label="Visualization views">
          {tabs.map(({ id, label, icon: Icon }) => <button key={id} className={`view-tab ${activeView === id ? "active" : ""}`} onClick={() => setActiveView(id)}><Icon size={16} />{label}</button>)}
          {hasActiveFilters && <span className="filter-badge">{filteredCount}/{data.dataset.publications.length} shown</span>}
        </nav>
        <div className="app-layout">
          <FilterSidebar />
          <div className="view-content">
            {activeView === "dashboard" && <Dashboard />}
            {activeView === "publications" && <Publications />}
            {activeView === "timeline" && <Timeline />}
            {activeView === "keywords" && <KeywordExplorer />}
            {activeView === "graph" && <CitationGraphView />}
          </div>
        </div>
      </main>
      {selectedPublicationId && <DetailPanel />}
    </AppContext.Provider>
  );
}
