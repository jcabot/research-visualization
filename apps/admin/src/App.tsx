import { useEffect, useMemo, useState } from "react";
import { BarChart3, Database } from "lucide-react";
import { BrowserRouter, NavLink, Navigate, Route, Routes, useNavigate } from "react-router-dom";

import { api } from "./api/client";
import type { InspectedFolder } from "./features/visualization/folder";
import type { WorkbookSource } from "./features/visualization/workbook";
import { PublicationMapImportPanel } from "./features/visualization/PublicationMapImportPanel";
import { VisualizationWorkspace } from "./pages/VisualizationWorkspace";

export function App() {
  return <BrowserRouter><WorkspaceRoutes /></BrowserRouter>;
}

function WorkspaceRoutes() {
  const [importEnabled, setImportEnabled] = useState<boolean | null>(null);
  const [importFolder, setImportFolder] = useState<InspectedFolder>();
  const [manualSource, setManualSource] = useState<WorkbookSource>();
  const importedSource = useMemo(() => {
    if (!importFolder?.workbook || !importFolder.current?.data.publications.length) return;
    return { file: importFolder.workbook, folder: importFolder.folder };
  }, [importFolder]);
  const researcher = importFolder?.inspection?.researcher ?? "";
  const navigate = useNavigate();

  useEffect(() => {
    const controller = new AbortController();
    api<{ importEnabled: boolean }>("/api/health", { signal: controller.signal })
      .then((status) => setImportEnabled(status.importEnabled === true))
      .catch(() => {
        if (!controller.signal.aborted) setImportEnabled(false);
      });
    return () => controller.abort();
  }, []);

  return (
    <div className="product-shell">
      <header className="product-header">
        <NavLink className="product-brand" to="/visualize">Research Atlas</NavLink>
        <nav className="product-tabs" aria-label="Workspace sections">
          {importEnabled && <NavLink to="/import"><Database size={17} /> Data import</NavLink>}
          <NavLink to="/visualize"><BarChart3 size={17} /> Data visualization</NavLink>
        </nav>
      </header>
      <Routes>
        <Route path="/visualize" element={<VisualizationWorkspace
          importEnabled={importEnabled === true}
          source={manualSource ?? importedSource}
          researcher={researcher}
          onOpen={setManualSource}
        />} />
        <Route path="/import" element={
          importEnabled === null ? <main className="workspace-state">Loading workspace…</main>
            : importEnabled ? <main className="admin-page">
              <PublicationMapImportPanel selection={importFolder}
                onSelect={(selection) => {
                  setImportFolder(selection);
                  setManualSource(undefined);
                }}
                onVisualize={() => navigate("/visualize")} />
            </main>
            : <Navigate to="/visualize" replace />
        } />
        <Route path="*" element={<Navigate to="/visualize" replace />} />
      </Routes>
    </div>
  );
}
