import { useMemo } from "react";
import { AlertTriangle, Loader2 } from "lucide-react";

import { WorkspaceVisualizer } from "../../../visualizer/src/WorkspaceVisualizer";
import { useWorkspaceData } from "../workspace/WorkspaceDataContext";

export function VisualizationWorkspace() {
  const { workspace, loading, error } = useWorkspaceData();

  const visualizationData = useMemo(() => ({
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
  }), [workspace]);

  if (error) return <main className="workspace-state"><AlertTriangle /> {error}</main>;
  if (loading) return <main className="workspace-state"><Loader2 className="spin" /> Loading visualization…</main>;
  if (workspace.publications.length === 0) {
    return <main className="empty-visualization"><h1>No data to visualize yet.</h1><p>Import a BibTeX file in the Data import tab, then come back here.</p></main>;
  }

  return <WorkspaceVisualizer data={visualizationData} />;
}
