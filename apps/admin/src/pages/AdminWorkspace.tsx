import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Loader2,
  LogOut,
  Trash2
} from "lucide-react";
import type { Publication, ResearcherProfile, Workspace } from "@research-vis/schema";

import { api, ApiError } from "../api/client";
import { useAuth } from "../auth/AuthContext";
import { PublicationsTable } from "../features/workspace/PublicationsTable";
import { createEmptyWorkspace } from "../store";

type ImportSource = "dblp" | "scholar";

type ImportResult = {
  source: ImportSource;
  imported: number;
  existing: number;
  total: number;
  lastRun: string;
};

const emptyProfile: ResearcherProfile = {
  name: "",
  dblpUrl: "",
  scholarUrl: "",
  orcid: "",
  homepage: ""
};

export function AdminWorkspace() {
  const { user, logout } = useAuth();
  const [workspace, setWorkspace] = useState<Workspace>(createEmptyWorkspace());
  const [profileDraft, setProfileDraft] = useState<ResearcherProfile>(emptyProfile);
  const [loading, setLoading] = useState(true);
  const [savingProfile, setSavingProfile] = useState(false);
  const [importing, setImporting] = useState<ImportSource | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadWorkspace = useCallback(async () => {
    const next = await api<Workspace>("/api/workspace");
    setWorkspace(next);
    setProfileDraft(next.profile);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    loadWorkspace()
      .catch((caught) => {
        if (!cancelled) {
          setError(caught instanceof ApiError ? caught.message : "Could not load workspace");
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [loadWorkspace]);

  async function saveProfile() {
    setSavingProfile(true);
    setError(null);
    try {
      const result = await api<{ profile: ResearcherProfile }>("/api/workspace/profile", {
        method: "PUT",
        body: profileDraft
      });
      setWorkspace((current) => ({ ...current, profile: result.profile }));
      setProfileDraft(result.profile);
      setMessage("Profile saved");
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Could not save profile");
    } finally {
      setSavingProfile(false);
    }
  }

  async function importFrom(source: ImportSource) {
    setImporting(source);
    setError(null);
    setMessage(null);
    try {
      const saved = await api<{ profile: ResearcherProfile }>("/api/workspace/profile", {
        method: "PUT",
        body: profileDraft
      });
      setProfileDraft(saved.profile);
      const result = await api<ImportResult>(`/api/imports/${source}`, { method: "POST" });
      await loadWorkspace();
      setMessage(
        result.imported === 0
          ? `No new ${labelFor(source)} papers since the last import (${result.existing} already stored).`
          : `Imported ${result.imported} new ${labelFor(source)} paper${result.imported === 1 ? "" : "s"}; ${result.existing} already stored.`
      );
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : `${labelFor(source)} import failed`);
    } finally {
      setImporting(null);
    }
  }

  async function deleteImportedData() {
    if (!window.confirm("Delete all imported publications and PDFs for this account? Profile URLs are kept.")) {
      return;
    }
    setDeleting(true);
    setError(null);
    try {
      const next = await api<Workspace>("/api/workspace/publications", { method: "DELETE" });
      setWorkspace(next);
      setMessage("Imported data deleted");
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Could not delete imported data");
    } finally {
      setDeleting(false);
    }
  }

  function replacePublication(publication: Publication) {
    setWorkspace((current) => ({
      ...current,
      publications: current.publications.map((item) => (
        item.id === publication.id ? publication : item
      ))
    }));
  }

  if (loading) {
    return (
      <main className="workspace-loading">
        <Loader2 className="spin" /> Loading workspace…
      </main>
    );
  }

  return (
    <main className="admin-page">
      <header className="hero">
        <div>
          <p className="eyebrow">Admin workspace</p>
          <h1>Import and curate your publication corpus.</h1>
        </div>
        <div className="hero-actions">
          <span className="status-pill">{user?.email}</span>
          <button className="secondary-action" type="button" onClick={() => void logout()}>
            <LogOut size={16} /> Sign out
          </button>
        </div>
      </header>

      <section className="profile-panel">
        <div className="panel-heading">
          <div>
            <h2>Researcher profiles</h2>
            <p>
              Save your DBLP and Google Scholar URLs, then import. Later runs only add papers
              that were not already imported for this account.
            </p>
          </div>
          <span className="status-pill">
            {workspace.publications.length} publication{workspace.publications.length === 1 ? "" : "s"}
          </span>
        </div>

        <div className="profile-grid">
          <label>
            <span>Researcher name</span>
            <input
              placeholder="Jane Doe"
              value={profileDraft.name}
              onChange={(event) => setProfileDraft({ ...profileDraft, name: event.target.value })}
            />
          </label>
          <label>
            <span>ORCID</span>
            <input
              placeholder="0000-0002-1825-0097"
              value={profileDraft.orcid}
              onChange={(event) => setProfileDraft({ ...profileDraft, orcid: event.target.value })}
            />
          </label>
          <label>
            <span>Homepage</span>
            <input
              placeholder="https://example.com"
              value={profileDraft.homepage}
              onChange={(event) => setProfileDraft({ ...profileDraft, homepage: event.target.value })}
            />
          </label>
        </div>

        <div className="profile-import-list">
          <ProfileImportRow
            label="DBLP profile URL"
            placeholder="https://dblp.org/pid/..."
            value={profileDraft.dblpUrl}
            lastRun={workspace.lastImports.dblp}
            importing={importing === "dblp"}
            disabled={Boolean(importing) || savingProfile}
            onChange={(dblpUrl) => setProfileDraft({ ...profileDraft, dblpUrl })}
            onImport={() => void importFrom("dblp")}
          />
          <ProfileImportRow
            label="Google Scholar profile URL"
            placeholder="https://scholar.google.com/citations?user=..."
            value={profileDraft.scholarUrl}
            lastRun={workspace.lastImports.scholar}
            importing={importing === "scholar"}
            disabled={Boolean(importing) || savingProfile}
            onChange={(scholarUrl) => setProfileDraft({ ...profileDraft, scholarUrl })}
            onImport={() => void importFrom("scholar")}
          />
        </div>

        <div className="profile-actions">
          <button className="primary-action" type="button" onClick={() => void saveProfile()} disabled={savingProfile}>
            {savingProfile ? <Loader2 size={16} className="spin" /> : <CheckCircle2 size={16} />}
            Save profiles
          </button>
          <button
            className="danger-action"
            type="button"
            onClick={() => void deleteImportedData()}
            disabled={deleting || workspace.publications.length === 0}
          >
            {deleting ? <Loader2 size={16} className="spin" /> : <Trash2 size={16} />}
            Delete imported data
          </button>
        </div>

        {message && <p className="form-success">{message}</p>}
        {(error || workspace.error) && (
          <p className="form-error">
            <AlertTriangle size={16} /> {error ?? workspace.error}
          </p>
        )}
      </section>

      <section className="profile-panel">
        <div className="panel-heading compact">
          <div>
            <h2>Imported publications</h2>
            <p>Edit metadata and attach a PDF when the import did not recover one.</p>
          </div>
        </div>
        <PublicationsTable publications={workspace.publications} onUpdated={replacePublication} />
      </section>
    </main>
  );
}

function ProfileImportRow({
  label,
  placeholder,
  value,
  lastRun,
  importing,
  disabled,
  onChange,
  onImport
}: {
  label: string;
  placeholder: string;
  value: string;
  lastRun?: string;
  importing: boolean;
  disabled: boolean;
  onChange: (value: string) => void;
  onImport: () => void;
}) {
  return (
    <div className="profile-import-row">
      <label>
        <span>{label}</span>
        <input
          placeholder={placeholder}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
      </label>
      <div className="profile-import-meta">
        <button
          className="primary-action"
          type="button"
          onClick={onImport}
          disabled={disabled || !value.trim()}
        >
          {importing ? <Loader2 size={16} className="spin" /> : <Download size={16} />}
          {lastRun ? "Import new papers" : "Import"}
        </button>
        {lastRun && (
          <span className="hint">Last import {new Date(lastRun).toLocaleString()}</span>
        )}
      </div>
    </div>
  );
}

function labelFor(source: ImportSource): string {
  switch (source) {
    case "dblp":
      return "DBLP";
    case "scholar":
      return "Scholar";
    default: {
      const exhaustive: never = source;
      throw new Error(`Unsupported import source: ${String(exhaustive)}`);
    }
  }
}
