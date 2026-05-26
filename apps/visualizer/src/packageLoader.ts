import {
  parsePackageData,
  validatePackageData,
  type CitationGraph,
  type PackageManifest,
  type PackageValidationResult,
  type ResearcherDataset
} from "@research-vis/schema";

export type LoadedPackage = {
  manifest: PackageManifest;
  dataset: ResearcherDataset;
  graph: CitationGraph;
  validation: PackageValidationResult;
};

async function loadJson(path: string): Promise<unknown> {
  const response = await fetch(path);
  if (!response.ok) {
    throw new Error(`Could not load ${path}: ${response.status}`);
  }

  return response.json();
}

async function readJsonFromFolder(
  handle: FileSystemDirectoryHandle,
  name: string
): Promise<unknown> {
  const fileHandle = await handle.getFileHandle(name);
  const file = await fileHandle.getFile();
  const text = await file.text();
  return JSON.parse(text);
}

export async function loadSamplePackage(): Promise<LoadedPackage> {
  const [manifest, dataset, graph] = await Promise.all([
    loadJson("/sample-package/manifest.json"),
    loadJson("/sample-package/researcher_dataset.json"),
    loadJson("/sample-package/citation_graph.json")
  ]);

  const validation = validatePackageData(manifest, dataset, graph);
  const parsed = parsePackageData(manifest, dataset, graph);

  return { ...parsed, validation };
}

export async function loadPackageFromFolder(
  handle: FileSystemDirectoryHandle
): Promise<LoadedPackage> {
  const [manifest, dataset, graph] = await Promise.all([
    readJsonFromFolder(handle, "manifest.json"),
    readJsonFromFolder(handle, "researcher_dataset.json"),
    readJsonFromFolder(handle, "citation_graph.json"),
  ]);

  const validation = validatePackageData(manifest, dataset, graph);
  const parsed = parsePackageData(manifest, dataset, graph);

  return { ...parsed, validation };
}
