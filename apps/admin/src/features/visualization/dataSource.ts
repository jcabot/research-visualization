import { visualizationSourceSchema } from "@research-vis/schema";
import type { VisualizationData } from "@research-vis/schema";

export type VisualizationSource = File | readonly File[] | string;

function parseVisualizationData(
  payload: unknown,
  resolvePdf: (path: string, publicationId: string) => string | undefined
): VisualizationData {
  const result = visualizationSourceSchema.safeParse(payload);
  if (!result.success) throw new Error("Expected a Research Atlas dataset or workspace JSON file.");

  return {
    ...result.data,
    publications: result.data.publications.map((publication) => ({
      ...publication,
      files: {
        ...publication.files,
        pdf: (publication.files.pdf ? resolvePdf(publication.files.pdf, publication.id) : undefined)
          ?? httpUrl(publication.sources.pdf)?.href
      }
    }))
  };
}

export async function loadVisualizationData(source: VisualizationSource, signal: AbortSignal): Promise<VisualizationData> {
  if (source instanceof File) {
    return parseVisualizationData(JSON.parse(await source.text()), (pdf) => httpUrl(pdf)?.href);
  }
  if (typeof source !== "string") return loadDatasetFolder(source, signal);

  const url = httpUrl(source, window.location.href);
  if (!url) throw new Error("Provide an HTTP or HTTPS URL for the dataset.");
  const response = await fetch(url, { signal, credentials: "omit", referrerPolicy: "no-referrer" });
  if (!response.ok) throw new Error(`Could not load the dataset (HTTP ${response.status}).`);
  return parseVisualizationData(await response.json(), (pdf) => httpUrl(pdf, response.url || url.href)?.href);
}

async function loadDatasetFolder(files: readonly File[], signal: AbortSignal): Promise<VisualizationData> {
  const rootJson = files.filter((file) =>
    file.webkitRelativePath.split("/").length === 2 && file.name.toLowerCase().endsWith(".json")
    && !["publication-map.json", "citation-report.json"].includes(file.name));
  const dataset = rootJson.find((file) => file.name === "workspace.json")
    ?? rootJson.find((file) => file.name === "publications.json")
    ?? (rootJson.length === 1 ? rootJson[0] : undefined);
  if (!dataset) {
    const workbook = files.some((file) => file.webkitRelativePath.split("/").length === 2 && file.name === "publications.xlsx");
    throw new Error(workbook
      ? "Convert the workbook with the Publication Map importer, then open the folder containing publications.json."
      : "Choose a folder containing workspace.json or publications.json.");
  }

  const payload: unknown = JSON.parse(await dataset.text());
  signal.throwIfAborted();

  const filesByPath = new Map(files.map((file) => [file.webkitRelativePath, file]));
  const folder = dataset.webkitRelativePath.split("/")[0];
  const base = `https://folder.invalid/${encodeURIComponent(folder)}/`;
  const objectUrls = new Map<File, string>();
  signal.addEventListener("abort", () => {
    for (const url of objectUrls.values()) URL.revokeObjectURL(url);
  }, { once: true });

  return parseVisualizationData(payload, (pdf, publicationId) => {
    const remote = httpUrl(pdf);
    if (remote) return remote.href;

    let file: File | undefined;
    const legacyPdf = `/api/workspace/publications/${publicationId}/pdf`;
    if (pdf === legacyPdf && /^[A-Za-z0-9_-]{1,128}$/.test(publicationId)) {
      file = filesByPath.get(`${folder}/${dataset.name}.pdfs/${publicationId}.pdf`)
        ?? filesByPath.get(`${folder}/pdfs/${publicationId}.pdf`);
    } else {
      const resolved = httpUrl(pdf, base);
      if (resolved?.href.startsWith(base)) {
        try {
          file = filesByPath.get(decodeURIComponent(resolved.pathname.slice(1)));
        } catch {
          return undefined;
        }
      }
    }
    if (!file || !file.name.toLowerCase().endsWith(".pdf")) return undefined;
    const existing = objectUrls.get(file);
    if (existing) return existing;
    const url = URL.createObjectURL(new Blob([file], { type: "application/pdf" }));
    objectUrls.set(file, url);
    return url;
  });
}

function httpUrl(value: string | undefined, baseUrl?: string): URL | undefined {
  if (!value) return;
  try {
    const url = new URL(value, baseUrl);
    if ((url.protocol === "http:" || url.protocol === "https:") && !url.username && !url.password) {
      return url;
    }
  } catch {
    return;
  }
}
