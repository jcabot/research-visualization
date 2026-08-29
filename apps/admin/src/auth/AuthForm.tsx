import { useState } from "react";
import type { FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";

import { ApiError } from "../api/client";
import { useAuth } from "./AuthContext";

type AuthMode = "login" | "signup";

const COPY: Record<AuthMode, {
  title: string;
  subtitle: string;
  submit: string;
  pending: string;
  switchLabel: string;
  switchTo: string;
  switchHref: string;
}> = {
  login: {
    title: "Welcome back",
    subtitle: "Sign in to manage your publication imports.",
    submit: "Sign in",
    pending: "Signing in…",
    switchLabel: "New here?",
    switchTo: "Create an account",
    switchHref: "/signup"
  },
  signup: {
    title: "Create an account",
    subtitle: "Each researcher keeps a private corpus, profiles, and imports.",
    submit: "Create account",
    pending: "Creating…",
    switchLabel: "Already have an account?",
    switchTo: "Sign in",
    switchHref: "/login"
  }
};

export function AuthForm({ mode }: { mode: AuthMode }) {
  const auth = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const copy = COPY[mode];
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const from = (location.state as { from?: string } | null)?.from ?? "/";

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setPending(true);
    try {
      if (mode === "login") {
        await auth.login(email, password);
      } else {
        await auth.signup(email, password);
      }
      navigate(from === "/login" || from === "/signup" ? "/" : from, { replace: true });
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Authentication failed");
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="auth-screen">
      <section className="auth-card">
        <div className="brand-mark auth-mark">RV</div>
        <h1>{copy.title}</h1>
        <p>{copy.subtitle}</p>
        <form className="auth-form" onSubmit={handleSubmit}>
          <label>
            <span>Email</span>
            <input
              type="email"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />
          </label>
          <label>
            <span>Password</span>
            <input
              type="password"
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              minLength={10}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />
          </label>
          {mode === "signup" && <p className="hint">Use at least 10 characters.</p>}
          {error && <p className="form-error">{error}</p>}
          <button className="primary-action" type="submit" disabled={pending}>
            {pending ? copy.pending : copy.submit}
          </button>
        </form>
        <p className="auth-switch">
          {copy.switchLabel}{" "}
          <Link to={copy.switchHref}>{copy.switchTo}</Link>
        </p>
      </section>
    </main>
  );
}
