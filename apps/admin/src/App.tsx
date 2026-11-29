import { useEffect, useState } from "react";
import { BarChart3, Database } from "lucide-react";
import { BrowserRouter, NavLink, Navigate, Route, Routes } from "react-router-dom";

import { api } from "./api/client";
import { AdminWorkspace } from "./pages/AdminWorkspace";
import { VisualizationWorkspace } from "./pages/VisualizationWorkspace";
import { WorkspaceDataProvider } from "./workspace/WorkspaceDataContext";

export function App() {
  const [importEnabled, setImportEnabled] = useState<boolean | null>(null);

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
    <BrowserRouter>
      <div className="product-shell">
        <header className="product-header">
          <NavLink className="product-brand" to="/visualize">Research Atlas</NavLink>
          <nav className="product-tabs" aria-label="Workspace sections">
            {importEnabled && <NavLink to="/import"><Database size={17} /> Data import</NavLink>}
            <NavLink to="/visualize"><BarChart3 size={17} /> Data visualization</NavLink>
          </nav>
        </header>
        <Routes>
          <Route path="/visualize" element={<VisualizationWorkspace importEnabled={importEnabled === true} />} />
          <Route path="/import" element={
            importEnabled === null ? <main className="workspace-state">Loading workspace…</main>
              : importEnabled ? <WorkspaceDataProvider><AdminWorkspace /></WorkspaceDataProvider>
              : <Navigate to="/visualize" replace />
          } />
          <Route path="*" element={<Navigate to="/visualize" replace />} />
        </Routes>
      </div>
    </BrowserRouter>
  );
}
