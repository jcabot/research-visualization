import { useCallback, useState } from "react";
import {
  AlertCircle,
  BarChart3,
  BookOpen,
  Clock,
  FolderOpen,
  Network,
  RefreshCw,
  Sparkles,
} from "lucide-react";
import { loadSamplePackage, loadPackageFromFolder } from "./packageLoader";
import {
  AppContext,
  applyFilters,
  emptyFilters,
  type AppContextValue,
  type Filters,
  type PackageData,
  type ViewId,
} from "./store";
import { Dashboard } from "./views/Dashboard";
import { Publications } from "./views/Publications";
import { Timeline } from "./views/Timeline";
import { KeywordExplorer } from "./views/KeywordExplorer";
import { CitationGraph } from "./views/CitationGraph";
import { FilterSidebar } from "./views/FilterSidebar";
import { DetailPanel } from "./views/DetailPanel";
import { ValidationScreen } from "./views/ValidationScreen";
import { LandingScreen } from "./views/LandingScreen";

const TABS: { id: ViewId; label: string; icon: typeof BarChart3 }[] = [
  { id: "dashboard", label: "Dashboard", icon: BarChart3 },
  { id: "publications", label: "Publications", icon: BookOpen },
  { id: "timeline", label: "Timeline", icon: Clock },
  { id: "keywords", label: "Keywords", icon: Sparkles },
  { id: "graph", label: "Citation Graph", icon: Network },
];

type PackageSource = { type: "sample" } | { type: "folder"; name: string };

export function App() {
  const [data, setData] = useState<PackageData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [activeView, setActiveView] = useState<ViewId>("dashboard");
  const [filters, setFilters] = useState<Filters>(emptyFilters);
  const [selectedPublicationId, setSelectedPublicationId] = useState<string | null>(null);
  const [packageSource, setPackageSource] = useState<PackageSource | null>(null);

  const toggleFilterValue = useCallback(
    (facet: keyof Filters, value: string | number) => {
      setFilters((prev) => {
        const arr = prev[facet] as (string | number)[];
        const next = arr.includes(value)
          ? arr.filter((v) => v !== value)
          : [...arr, value];
        return { ...prev, [facet]: next };
      });
    },
    []
  );

  const handleLoadSample = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const pkg = await loadSamplePackage();
      setData(pkg);
      setPackageSource({ type: "sample" });
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : "Could not load sample package");
    } finally {
      setLoading(false);
    }
  }, []);

  const handleOpenFolder = useCallback(async () => {
    if (!("showDirectoryPicker" in window)) return;
    try {
      const handle: FileSystemDirectoryHandle = await (window as any).showDirectoryPicker({ mode: "read" });
      setLoading(true);
      setError(null);
      try {
        const pkg = await loadPackageFromFolder(handle);
        setData(pkg);
        setPackageSource({ type: "folder", name: handle.name });
      } catch (reason: unknown) {
        setError(reason instanceof Error ? reason.message : "Could not load package from folder");
      } finally {
        setLoading(false);
      }
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") return;
    }
  }, []);

  const handleSwitchPackage = useCallback(() => {
    setData(null);
    setError(null);
    setPackageSource(null);
    setFilters(emptyFilters);
    setSelectedPublicationId(null);
    setActiveView("dashboard");
  }, []);

  if (!data && !error) {
    return (
      <LandingScreen
        onLoadSample={handleLoadSample}
        onOpenFolder={handleOpenFolder}
        loading={loading}
      />
    );
  }

  if (error) {
    return (
      <main className="visualizer-shell">
        <section className="load-error">
          <AlertCircle size={48} />
          <h1>Package could not be loaded</h1>
          <p>{error}</p>
          <button
            className="small-btn"
            style={{ marginTop: 16 }}
            onClick={handleSwitchPackage}
          >
            <RefreshCw size={14} style={{ verticalAlign: "middle", marginRight: 4 }} />
            Try again
          </button>
        </section>
      </main>
    );
  }

  if (!data) {
    return <main className="visualizer-shell loading">Loading package...</main>;
  }

  const ctx: AppContextValue = {
    data,
    filters,
    activeView,
    selectedPublicationId,
    setFilters,
    setActiveView,
    selectPublication: setSelectedPublicationId,
    toggleFilterValue,
  };

  const filteredCount = applyFilters(data.dataset.publications, filters).length;
  const totalCount = data.dataset.publications.length;
  const hasActiveFilters = Object.values(filters).some((arr) => arr.length > 0);

  return (
    <AppContext.Provider value={ctx}>
      <main className="visualizer-shell">
        <header className="visualizer-hero">
          <div>
            <p className="eyebrow">Read-only visualizer</p>
            <h1>{data.manifest.researcher.name}</h1>
            <p className="hero-copy">
              Interactive exploration of publications, keywords, funding, and citation dependencies.
            </p>
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "flex-start", flexShrink: 0 }}>
            <button className="package-source-btn" onClick={handleSwitchPackage} title="Switch package">
              {packageSource?.type === "folder" ? (
                <>
                  <FolderOpen size={14} />
                  {packageSource.name}/
                </>
              ) : (
                <>
                  <BookOpen size={14} />
                  Sample
                </>
              )}
              <RefreshCw size={12} />
            </button>
            <div className={`validation-badge ${data.validation.ok ? "ok" : "warn"}`}>
              {data.validation.ok
                ? "Package valid"
                : `${data.validation.errors.length} issue${data.validation.errors.length !== 1 ? "s" : ""}`}
            </div>
          </div>
        </header>

        {!data.validation.ok && <ValidationScreen validation={data.validation} />}

        <nav className="view-tabs" aria-label="Visualizer views">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                className={`view-tab ${activeView === tab.id ? "active" : ""}`}
                onClick={() => setActiveView(tab.id)}
              >
                <Icon size={16} />
                {tab.label}
              </button>
            );
          })}
          {hasActiveFilters && (
            <span className="filter-badge">{filteredCount}/{totalCount} shown</span>
          )}
        </nav>

        <div className="app-layout">
          <FilterSidebar />
          <div className="view-content">
            {activeView === "dashboard" && <Dashboard />}
            {activeView === "publications" && <Publications />}
            {activeView === "timeline" && <Timeline />}
            {activeView === "keywords" && <KeywordExplorer />}
            {activeView === "graph" && <CitationGraph />}
          </div>
        </div>
      </main>

      {selectedPublicationId && <DetailPanel />}
    </AppContext.Provider>
  );
}
