import type { VisualizationData } from "@research-vis/schema";

import { readPublicationWorkbook, type WorkbookSource } from "./workbook";
import type { DatasetFolder } from "./folder";

function withPdfLinks(
  data: VisualizationData,
  resolvePdf: (path: string, publicationId: string) => string | undefined
): VisualizationData {
  return {
    ...data,
    publications: data.publications.map((publication) => ({
      ...publication,
      files: {
        ...publication.files,
        pdf: (publication.files.pdf ? resolvePdf(publication.files.pdf, publication.id) : undefined)
          ?? httpUrl(publication.sources.pdf)?.href
      }
    }))
  };
}

export async function loadVisualizationData({ folder, file }: WorkbookSource, signal: AbortSignal) {
  const data = await readPublicationWorkbook(file);
  signal.throwIfAborted();
  const filename = file.name.replace(/\.xlsx$/i, ".json");
  const base = "https://folder.invalid/selected/";
  const objectUrls = new Map<File, string>();
  signal.addEventListener("abort", () => {
    for (const url of objectUrls.values()) URL.revokeObjectURL(url);
  }, { once: true });

  function resolvePdfs(directory: DatasetFolder) {
    signal.throwIfAborted();
    return withPdfLinks(data, (pdf, publicationId) => resolvePdf(directory, pdf, publicationId));
  }

  function resolvePdf(folder: DatasetFolder, pdf: string, publicationId: string) {
    const remote = httpUrl(pdf);
    if (remote) return remote.href;

    let file: File | undefined;
    const legacyPdf = `/api/workspace/publications/${publicationId}/pdf`;
    if (pdf === legacyPdf && /^[A-Za-z0-9_-]{1,128}$/.test(publicationId)) {
      file = folder.files.get(`${filename}.pdfs/${publicationId}.pdf`)
        ?? folder.files.get(`pdfs/${publicationId}.pdf`);
    } else {
      const resolved = httpUrl(pdf, base);
      if (resolved?.href.startsWith(base)) {
        try {
          file = folder.files.get(decodeURIComponent(resolved.pathname.slice("/selected/".length)));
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
  }

  const resolved = resolvePdfs(folder);
  // Keep the original references separate from the browser's temporary blob URLs.
  const pdfReferences = new Map<number, string>();
  const missingPdfIds = new Set<number>();
  data.publications.forEach((paper, index) => {
    if (!paper.files.pdf) return;
    pdfReferences.set(index, paper.files.pdf);
    if (!resolved.publications[index].files.pdf) missingPdfIds.add(index);
  });
  return { ...resolved, pdfReferences, missingPdfIds, resolvePdfs };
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
