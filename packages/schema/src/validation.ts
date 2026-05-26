import { citationGraphSchema, type CitationGraph } from "./graph";
import { packageManifestSchema, type PackageManifest } from "./manifest";
import { datasetSchema, type ResearcherDataset } from "./publication";

export type PackageValidationResult = {
  ok: boolean;
  errors: string[];
};

export function validatePackageData(
  manifest: unknown,
  dataset: unknown,
  graph: unknown
): PackageValidationResult {
  const errors: string[] = [];
  const manifestResult = packageManifestSchema.safeParse(manifest);
  const datasetResult = datasetSchema.safeParse(dataset);
  const graphResult = citationGraphSchema.safeParse(graph);

  if (!manifestResult.success) {
    errors.push(...manifestResult.error.issues.map((issue) => `manifest: ${issue.path.join(".")} ${issue.message}`));
  }

  if (!datasetResult.success) {
    errors.push(...datasetResult.error.issues.map((issue) => `dataset: ${issue.path.join(".")} ${issue.message}`));
  }

  if (!graphResult.success) {
    errors.push(...graphResult.error.issues.map((issue) => `graph: ${issue.path.join(".")} ${issue.message}`));
  }

  if (manifestResult.success && datasetResult.success) {
    const declared = manifestResult.data.counts.publications;
    const actual = datasetResult.data.publications.length;
    if (declared !== actual) {
      errors.push(`manifest: counts.publications is ${declared}, but dataset has ${actual}`);
    }
  }

  if (manifestResult.success && graphResult.success) {
    const declared = manifestResult.data.counts.citation_edges;
    const actual = graphResult.data.edges.length;
    if (declared !== actual) {
      errors.push(`manifest: counts.citation_edges is ${declared}, but graph has ${actual}`);
    }
  }

  return { ok: errors.length === 0, errors };
}

export function parsePackageData(
  manifest: unknown,
  dataset: unknown,
  graph: unknown
): { manifest: PackageManifest; dataset: ResearcherDataset; graph: CitationGraph } {
  return {
    manifest: packageManifestSchema.parse(manifest),
    dataset: datasetSchema.parse(dataset),
    graph: citationGraphSchema.parse(graph)
  };
}
