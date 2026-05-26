import { createContext, useContext } from "react";
import type { Publication, FundingRecord, CitationEdge } from "@research-vis/schema";

export type StageId = "profiles" | "collect" | "review" | "analyze" | "export";
export type StageStatus = "pending" | "ready" | "active" | "complete" | "error";
export type AdminView = "collection" | "workbook" | "package";

export type ResearcherProfile = {
  name: string;
  dblpUrl: string;
  scholarUrl: string;
  orcid: string;
  homepage: string;
};

export type ReviewIssue = {
  id: string;
  publicationId: string;
  field: string;
  dblpValue?: string;
  scholarValue?: string;
  suggestedValue?: string;
  resolution?: string;
};

export type CollectionStatus = "idle" | "collecting" | "done" | "error";

export type WorkspaceState = {
  profile: ResearcherProfile;
  publications: Publication[];
  fundingRecords: FundingRecord[];
  citationEdges: CitationEdge[];
  reviewIssues: ReviewIssue[];
  stages: Record<StageId, StageStatus>;
  activeView: AdminView;
  collectionLog: string[];
  collectionStatus: CollectionStatus;
  error: string | null;
  workspaceFolderHandle: FileSystemDirectoryHandle | null;
  workspaceFolderName: string;
};

export type WorkspaceActions = {
  setProfile: (profile: Partial<ResearcherProfile>) => void;
  setActiveView: (view: AdminView) => void;
  addPublications: (pubs: Publication[]) => void;
  updatePublication: (id: string, update: Partial<Publication>) => void;
  removePublication: (id: string) => void;
  setPublications: (pubs: Publication[]) => void;
  setCollectionStatus: (status: CollectionStatus, error?: string | null) => void;
  setCitationEdges: (edges: CitationEdge[]) => void;
  addReviewIssue: (issue: ReviewIssue) => void;
  resolveReviewIssue: (id: string, resolution: string) => void;
  setStageStatus: (stage: StageId, status: StageStatus) => void;
  addLogEntry: (msg: string) => void;
  resetWorkspace: () => void;
  exportState: () => string;
  importState: (json: string) => void;
  setWorkspaceFolder: (handle: FileSystemDirectoryHandle) => void;
};

export type WorkspaceContextValue = WorkspaceState & WorkspaceActions;

export const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export function useWorkspace(): WorkspaceContextValue {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error("useWorkspace must be used within WorkspaceContext.Provider");
  return ctx;
}

export const emptyProfile: ResearcherProfile = {
  name: "",
  dblpUrl: "",
  scholarUrl: "",
  orcid: "",
  homepage: "",
};

export const defaultStages: Record<StageId, StageStatus> = {
  profiles: "active",
  collect: "pending",
  review: "pending",
  analyze: "pending",
  export: "pending",
};

export function createEmptyWorkspace(): WorkspaceState {
  return {
    profile: { ...emptyProfile },
    publications: [],
    fundingRecords: [],
    citationEdges: [],
    reviewIssues: [],
    stages: { ...defaultStages },
    activeView: "collection",
    collectionLog: [],
    collectionStatus: "idle",
    error: null,
    workspaceFolderHandle: null,
    workspaceFolderName: "",
  };
}

const STORAGE_KEY = "research-vis-admin-workspace";

export function loadFromStorage(): WorkspaceState | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as WorkspaceState;
  } catch {
    return null;
  }
}

export function saveToStorage(state: WorkspaceState): void {
  try {
    const { collectionLog, activeView, workspaceFolderHandle, ...persistable } = state;
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...persistable, activeView: "collection", collectionLog: collectionLog.slice(-50) }));
  } catch {
    // storage full or unavailable
  }
}

export function clearStorage(): void {
  localStorage.removeItem(STORAGE_KEY);
}
