import type { Publication, CitationEdge } from "@research-vis/schema";
import type { WorkspaceState, ResearcherProfile } from "../../store";

async function writeTextFile(
  dir: FileSystemDirectoryHandle,
  name: string,
  content: string
): Promise<void> {
  const file = await dir.getFileHandle(name, { create: true });
  const writable = await file.createWritable();
  await writable.write(content);
  await writable.close();
}

async function readTextFile(
  dir: FileSystemDirectoryHandle,
  name: string
): Promise<string | null> {
  try {
    const file = await dir.getFileHandle(name);
    const blob = await file.getFile();
    return await blob.text();
  } catch {
    return null;
  }
}

function buildManifest(profile: ResearcherProfile, state: WorkspaceState) {
  return {
    schema_version: "1.0.0",
    created_at: new Date().toISOString(),
    created_by: "research-vis-admin",
    researcher: {
      name: profile.name,
      dblp_url: profile.dblpUrl || undefined,
      google_scholar_url: profile.scholarUrl || undefined,
    },
    files: {
      workbook: "publications.xlsx",
      dataset: "researcher_dataset.json",
      graph: "citation_graph.json",
      bibtex: "combined.bib",
    },
    counts: {
      publications: state.publications.length,
      citation_edges: state.citationEdges.length,
      pdfs: state.publications.filter((p) => p.statuses?.pdf === "downloaded" || p.statuses?.pdf === "found").length,
      review_issues_open: state.reviewIssues.filter((i) => !i.resolution).length,
    },
  };
}

function buildDataset(profile: ResearcherProfile, publications: Publication[]) {
  return {
    schema_version: "1.0.0",
    researcher: {
      name: profile.name,
      dblp_url: profile.dblpUrl || undefined,
      google_scholar_url: profile.scholarUrl || undefined,
      orcid: profile.orcid || undefined,
    },
    publications,
  };
}

function buildCitationGraph(edges: CitationEdge[]) {
  return {
    schema_version: "1.0.0",
    edges,
  };
}

function buildCombinedBib(publications: Publication[]): string {
  return publications
    .filter((p) => p.sources?.bibtex)
    .map((p) => p.sources.bibtex)
    .join("\n\n");
}

export async function saveDatasetToFolder(
  handle: FileSystemDirectoryHandle,
  state: WorkspaceState
): Promise<void> {
  const manifest = buildManifest(state.profile, state);
  const dataset = buildDataset(state.profile, state.publications);
  const graph = buildCitationGraph(state.citationEdges);
  const bib = buildCombinedBib(state.publications);

  await Promise.all([
    writeTextFile(handle, "manifest.json", JSON.stringify(manifest, null, 2)),
    writeTextFile(handle, "researcher_dataset.json", JSON.stringify(dataset, null, 2)),
    writeTextFile(handle, "citation_graph.json", JSON.stringify(graph, null, 2)),
    writeTextFile(handle, "combined.bib", bib),
  ]);
}

export async function saveBibtexFiles(
  handle: FileSystemDirectoryHandle,
  publications: Publication[]
): Promise<void> {
  const bibtexDir = await handle.getDirectoryHandle("bibtex", { create: true });
  const withBib = publications.filter((p) => p.sources?.bibtex);
  for (const pub of withBib) {
    const safeName = pub.id.replace(/[^a-zA-Z0-9_-]/g, "_");
    await writeTextFile(bibtexDir, `${safeName}.bib`, pub.sources.bibtex!);
  }
}

export async function saveAbstracts(
  handle: FileSystemDirectoryHandle,
  publications: Publication[]
): Promise<void> {
  const abstractsDir = await handle.getDirectoryHandle("abstracts", { create: true });
  const withAbstract = publications.filter((p) => p.abstract);
  for (const pub of withAbstract) {
    const safeName = pub.id.replace(/[^a-zA-Z0-9_-]/g, "_");
    await writeTextFile(abstractsDir, `${safeName}.txt`, pub.abstract!);
  }
}

export async function loadWorkspaceFromFolder(
  handle: FileSystemDirectoryHandle
): Promise<Partial<WorkspaceState> | null> {
  const manifestRaw = await readTextFile(handle, "manifest.json");
  const datasetRaw = await readTextFile(handle, "researcher_dataset.json");

  if (!manifestRaw || !datasetRaw) return null;

  try {
    const manifest = JSON.parse(manifestRaw);
    const dataset = JSON.parse(datasetRaw);
    const graphRaw = await readTextFile(handle, "citation_graph.json");
    const graph = graphRaw ? JSON.parse(graphRaw) : { schema_version: "1.0.0", edges: [] };

    return {
      profile: {
        name: dataset.researcher?.name ?? manifest.researcher?.name ?? "",
        dblpUrl: dataset.researcher?.dblp_url ?? "",
        scholarUrl: dataset.researcher?.google_scholar_url ?? "",
        orcid: dataset.researcher?.orcid ?? "",
        homepage: "",
      },
      publications: dataset.publications ?? [],
      citationEdges: graph.edges ?? [],
      collectionStatus: (dataset.publications?.length ?? 0) > 0 ? "done" as const : "idle" as const,
    };
  } catch {
    return null;
  }
}
