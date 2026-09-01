import { useEffect, useState } from "react";
import { BarChart3, Database, LogOut } from "lucide-react";
import { BrowserRouter, NavLink, Navigate, Outlet, Route, Routes, useLocation } from "react-router-dom";

import { AuthForm } from "./auth/AuthForm";
import { AuthGate } from "./auth/AuthGate";
import { AuthProvider, useAuth } from "./auth/AuthContext";
import { AdminWorkspace } from "./pages/AdminWorkspace";
import { VisualizationWorkspace } from "./pages/VisualizationWorkspace";
import { WorkspaceDataProvider } from "./workspace/WorkspaceDataContext";

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<PublicAuthPage mode="login" />} />
          <Route path="/signup" element={<PublicAuthPage mode="signup" />} />
          <Route path="/" element={<Navigate to="/import" replace />} />
          <Route element={<AuthenticatedShell />}>
            <Route path="/import" element={null} />
            <Route path="/visualize" element={null} />
          </Route>
          <Route path="*" element={<Navigate to="/import" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}

function AuthenticatedShell() {
  const { user, logout } = useAuth();
  return (
    <AuthGate>
      <WorkspaceDataProvider>
        <div className="product-shell">
          <header className="product-header">
            <NavLink className="product-brand" to="/import">Research Atlas</NavLink>
            <nav className="product-tabs" aria-label="Workspace sections">
              <NavLink to="/import"><Database size={17} /> Data import</NavLink>
              <NavLink to="/visualize"><BarChart3 size={17} /> Data visualization</NavLink>
            </nav>
            <div className="product-account">
              <span>{user?.email}</span>
              <button className="secondary-action" type="button" onClick={() => void logout()}>
                <LogOut size={16} /> Sign out
              </button>
            </div>
          </header>
          <KeepAliveTabs />
          <Outlet />
        </div>
      </WorkspaceDataProvider>
    </AuthGate>
  );
}

function KeepAliveTabs() {
  const { pathname } = useLocation();
  const showImport = pathname !== "/visualize";
  const [seenImport, setSeenImport] = useState(showImport);

  useEffect(() => {
    if (showImport) {
      setSeenImport(true);
    }
  }, [showImport]);

  return (
    <>
      {seenImport && (
        <div className="tab-panel" hidden={!showImport}>
          <AdminWorkspace />
        </div>
      )}
      {!showImport && (
        <div className="tab-panel">
          <VisualizationWorkspace />
        </div>
      )}
    </>
  );
}

function PublicAuthPage({ mode }: { mode: "login" | "signup" }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <main className="auth-screen">
        <p className="muted">Loading session…</p>
      </main>
    );
  }
  if (user) {
    return <Navigate to="/" replace />;
  }
  return <AuthForm mode={mode} />;
}
