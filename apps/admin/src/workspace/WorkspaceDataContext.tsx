import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { Dispatch, ReactNode, SetStateAction } from "react";
import type { Publication, Workspace } from "@research-vis/schema";

import { api, ApiError } from "../api/client";
import { useAuth } from "../auth/AuthContext";
import { createEmptyWorkspace } from "../store";

type WorkspaceDataValue = {
  workspace: Workspace;
  loading: boolean;
  error: string | null;
  setWorkspace: Dispatch<SetStateAction<Workspace>>;
  reload: () => Promise<Workspace>;
  replacePublication: (publication: Publication) => void;
};

const WorkspaceDataContext = createContext<WorkspaceDataValue | null>(null);

export function WorkspaceDataProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [workspace, setWorkspace] = useState<Workspace>(createEmptyWorkspace);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    const next = await api<Workspace>("/api/workspace");
    setWorkspace(next);
    setError(null);
    return next;
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    reload()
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
  }, [reload, user?.uid]);

  const replacePublication = useCallback((publication: Publication) => {
    setWorkspace((current) => ({
      ...current,
      publications: current.publications.map((item) => (
        item.id === publication.id ? publication : item
      ))
    }));
  }, []);

  const value = useMemo<WorkspaceDataValue>(() => ({
    workspace,
    loading,
    error,
    setWorkspace,
    reload,
    replacePublication
  }), [workspace, loading, error, reload, replacePublication]);

  return <WorkspaceDataContext.Provider value={value}>{children}</WorkspaceDataContext.Provider>;
}

export function useWorkspaceData(): WorkspaceDataValue {
  const context = useContext(WorkspaceDataContext);
  if (!context) {
    throw new Error("useWorkspaceData must be used within WorkspaceDataProvider");
  }
  return context;
}
