import { useEffect, useState } from "react";
import { BarChart3, Database } from "lucide-react";
import { BrowserRouter, NavLink, Navigate, Route, Routes, useNavigate } from "react-router-dom";

import { api } from "./api/client";
import type { InspectedFolder } from "./features/visualization/folder";
import type { WorkbookSource } from "./features/visualization/workbook";
import { PublicationMapImportPanel } from "./features/visualization/PublicationMapImportPanel";
import { VisualizationWorkspace } from "./pages/VisualizationWorkspace";
import { WorkspaceDataProvider, useWorkspaceData } from "./workspace/WorkspaceDataContext";

export function App() {
  return <BrowserRouter><WorkspaceDataProvider><WorkspaceRoutes /></WorkspaceDataProvider></BrowserRouter>;
}

function WorkspaceRoutes() {
  const [importEnabled, setImportEnabled] = useState<boolean | null>(null);
  const [importFolder, setImportFolder] = useState<InspectedFolder>();
  const [localSource, setLocalSource] = useState<WorkbookSource>();
  const { workspace } = useWorkspaceData();
  const researcher = workspace.profile.name;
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
          source={localSource}
          researcher={researcher}
          onOpen={setLocalSource}
        />} />
        <Route path="/import" element={
          importEnabled === null ? <main className="workspace-state">Loading workspace…</main>
            : importEnabled ? <main className="admin-page">
              <PublicationMapImportPanel selection={importFolder} onSelect={setImportFolder} onVisualize={(dataset) => {
                setLocalSource(dataset);
                navigate("/visualize");
              }} />
            </main>
            : <Navigate to="/visualize" replace />
        } />
        <Route path="*" element={<Navigate to="/visualize" replace />} />
      </Routes>
    </div>
  );
}
