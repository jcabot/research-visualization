import { createContext, useContext } from "react";
import type {
  CollectionStatus,
  ResearcherProfile,
  ReviewIssue,
  StageId,
  StageStatus,
  Workspace
} from "@research-vis/schema";

export type AdminView = "collection" | "workbook" | "package";

export type WorkspaceState = Workspace & {
  activeView: AdminView;
  workspaceFolderHandle: FileSystemDirectoryHandle | null;
  workspaceFolderName: string;
};

export type WorkspaceActions = {
  setActiveView: (view: AdminView) => void;
  setWorkspaceFolder: (handle: FileSystemDirectoryHandle) => void;
};

export type WorkspaceContextValue = WorkspaceState & WorkspaceActions;

export const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export function useWorkspace(): WorkspaceContextValue {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) {
    throw new Error("useWorkspace must be used within WorkspaceContext.Provider");
  }
  return ctx;
}

export const emptyProfile: ResearcherProfile = {
  name: "",
  dblpUrl: "",
  scholarUrl: "",
  orcid: "",
  homepage: ""
};

export const defaultStages: Record<StageId, StageStatus> = {
  profiles: "active",
  collect: "pending",
  review: "pending",
  analyze: "pending",
  export: "pending"
};

export function createEmptyWorkspace(): Workspace {
  return {
    profile: { ...emptyProfile },
    publications: [],
    fundingRecords: [],
    citationEdges: [],
    reviewIssues: [],
    stages: { ...defaultStages },
    collectionLog: [],
    collectionStatus: "idle",
    error: null,
    lastImports: {}
  };
}

export type { CollectionStatus, ResearcherProfile, ReviewIssue, StageId, StageStatus, Workspace };
