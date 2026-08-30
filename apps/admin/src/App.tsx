import { BarChart3, Database, LogOut } from "lucide-react";
import { BrowserRouter, NavLink, Navigate, Route, Routes } from "react-router-dom";

import { AuthForm } from "./auth/AuthForm";
import { AuthGate } from "./auth/AuthGate";
import { AuthProvider, useAuth } from "./auth/AuthContext";
import { AdminWorkspace } from "./pages/AdminWorkspace";
import { VisualizationWorkspace } from "./pages/VisualizationWorkspace";

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<PublicAuthPage mode="login" />} />
          <Route path="/signup" element={<PublicAuthPage mode="signup" />} />
          <Route path="/" element={<Navigate to="/import" replace />} />
          <Route path="/import" element={<AuthenticatedShell><AdminWorkspace /></AuthenticatedShell>} />
          <Route path="/visualize" element={<AuthenticatedShell><VisualizationWorkspace /></AuthenticatedShell>} />
          <Route path="*" element={<Navigate to="/import" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}

function AuthenticatedShell({ children }: { children: React.ReactNode }) {
  const { user, logout } = useAuth();
  return (
    <AuthGate>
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
        {children}
      </div>
    </AuthGate>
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
