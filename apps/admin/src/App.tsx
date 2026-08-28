import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";

import { AuthForm } from "./auth/AuthForm";
import { AuthGate } from "./auth/AuthGate";
import { AuthProvider, useAuth } from "./auth/AuthContext";
import { AdminWorkspace } from "./pages/AdminWorkspace";

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<PublicAuthPage mode="login" />} />
          <Route path="/signup" element={<PublicAuthPage mode="signup" />} />
          <Route
            path="/"
            element={(
              <AuthGate>
                <AdminWorkspace />
              </AuthGate>
            )}
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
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
