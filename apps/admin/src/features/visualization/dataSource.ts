import type { VisualizationData } from "@research-vis/schema";

import { readPublicationWorkbook, type WorkbookSource } from "./workbook";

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

export async function loadVisualizationData({ folder, file }: WorkbookSource, signal: AbortSignal): Promise<VisualizationData> {
  const data = await readPublicationWorkbook(file);
  signal.throwIfAborted();
  const filename = file.name.replace(/\.xlsx$/i, ".json");
  const base = "https://folder.invalid/selected/";
  const objectUrls = new Map<File, string>();
  signal.addEventListener("abort", () => {
    for (const url of objectUrls.values()) URL.revokeObjectURL(url);
  }, { once: true });

  return withPdfLinks(data, (pdf, publicationId) => {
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
