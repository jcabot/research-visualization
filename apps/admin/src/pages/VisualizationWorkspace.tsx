import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Loader2 } from "lucide-react";
import type { Workspace } from "@research-vis/schema";

import { WorkspaceVisualizer } from "../../../visualizer/src/WorkspaceVisualizer";
import { api, ApiError } from "../api/client";

export function VisualizationWorkspace() {
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api<Workspace>("/api/workspace")
      .then((result) => { if (!cancelled) setWorkspace(result); })
      .catch((caught) => {
        if (!cancelled) setError(caught instanceof ApiError ? caught.message : "Could not load visualization data");
      });
    return () => { cancelled = true; };
  }, []);

  const visualizationData = useMemo(() => workspace ? ({
    manifest: {
      schema_version: "1.0",
      created_at: new Date().toISOString(),
      created_by: "Research Atlas",
      researcher: {
        name: workspace.profile.name || "Researcher",
        ...(workspace.profile.scholarUrl ? { google_scholar_url: workspace.profile.scholarUrl } : {})
      },
      files: { workbook: "", dataset: "", graph: "", bibtex: "" },
      counts: {
        publications: workspace.publications.length,
        citation_edges: workspace.citationEdges.length,
        pdfs: workspace.publications.filter((publication) => publication.files.pdf).length,
        review_issues_open: workspace.reviewIssues.filter((issue) => !issue.resolution).length
      }
    },
    dataset: {
      schema_version: "1.0",
      researcher: {
        name: workspace.profile.name || "Researcher",
        ...(workspace.profile.scholarUrl ? { google_scholar_url: workspace.profile.scholarUrl } : {}),
        ...(workspace.profile.orcid ? { orcid: workspace.profile.orcid } : {})
      },
      publications: workspace.publications
    },
    graph: { schema_version: "1.0", edges: workspace.citationEdges }
  }) : null, [workspace]);

  if (error) return <main className="workspace-state"><AlertTriangle /> {error}</main>;
  if (!visualizationData) return <main className="workspace-state"><Loader2 className="spin" /> Loading visualization…</main>;
  if (workspace?.publications.length === 0) {
    return <main className="empty-visualization"><h1>No data to visualize yet.</h1><p>Import a BibTeX file in the Data import tab, then come back here.</p></main>;
  }

  return <WorkspaceVisualizer data={visualizationData} />;
}
