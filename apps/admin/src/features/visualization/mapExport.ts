import type { VisualizationData } from "@research-vis/schema";
import type { MapAppearance } from "./reference/map.js";
import { researcherLinks, toMapPapers } from "./mapData";
import { hostedFolder, pdfSources, type PdfReferences } from "./pdfExport";
import renderer from "./reference/map.js?raw";
import template from "./reference/map.html?raw";
import styles from "./reference/map.css?inline";

export const mapFilename = "research-map.html";

type PdfExport = { mode: "none" | "local" }
  | { mode: "server"; references: PdfReferences }
  | { mode: "hosted"; references: PdfReferences; folder: string };

export function standaloneMap(data: VisualizationData, paths = new Map<number, string>(), appearance?: MapAppearance) {
  // Regenerate public BibTeX from displayed fields. Original entries may contain
  // private notes or local paths. Never serialize the workbook or analysis cache.
  const papers = toMapPapers({
    ...data, publications: data.publications.map(paper => ({ ...paper, bibtex: undefined }))
  }).map(paper => ({ ...paper, pdf_url: paths.get(paper.id) }));
  const settings = {
    title: data.researcher.name, ...data.mapSettings, researcherLinks: researcherLinks(data.researcher), appearance
  };
  const payload = JSON.stringify({ papers, settings }).replace(/</g, "\\u003c");
  return `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Research publication map</title>
<style>body{margin:0}#atlas{min-height:100vh}</style>
</head><body>
<div id="atlas"></div>
<template id="map">
<style>
${styles}
main { padding-bottom: 0; }
footer { padding: 18px 16px; text-align: center; font-size: 12px; }
footer a { color: var(--muted); text-underline-offset: 3px; }
footer a:hover { color: var(--accent); }
</style>
${template}
<footer>
  <a href="https://github.com/jcabot/research-visualization" target="_blank" rel="noopener noreferrer">Created with Research Atlas</a>
</footer>
</template>
<script type="application/json" id="portfolio">${payload}</script>
<script type="module">
${renderer}
const root = document.getElementById("atlas").attachShadow({mode:"open"});
root.append(document.getElementById("map").content.cloneNode(true));
const {papers, settings} = JSON.parse(document.getElementById("portfolio").textContent);
mountPublicationMap(root, papers, settings);
document.title = root.querySelector("#map-title").textContent;
</script>
</body></html>`;
}

export async function exportMap(data: VisualizationData, pdf: PdfExport, appearance?: MapAppearance,
  onProgress?: (processed: number, total: number, included: number) => void) {
  const paths = new Map<number, string>();
  const sources = pdfSources(data, "references" in pdf ? pdf.references : new Map());
  if (pdf.mode === "none" || pdf.mode === "hosted") {
    if (pdf.mode === "hosted") {
      const base = hostedFolder(pdf.folder);
      if (!base || !sources.hosted.size) throw new Error("Choose a valid HTTPS folder and a workbook with linked PDFs.");
      for (const [index, path] of sources.hosted) paths.set(index, base + path);
    }
    return new File([standaloneMap(data, paths, appearance)], mapFilename, { type: "text/html;charset=utf-8" });
  }
  const urls = sources[pdf.mode];
  if (!urls.size) throw new Error("No linked PDFs are available from this source.");
  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  const unique = [...new Set(urls.values())];
  const bundled = new Map<string, string>();
  let processed = 0;
  for (const [index, url] of unique.entries()) {
    const response = pdf.mode === "local" ? await fetch(url)
      : await fetch(url, { mode: "same-origin", redirect: "error" });
    if (response.ok) {
      const bytes = await response.arrayBuffer();
      if (new TextDecoder().decode(bytes.slice(0, 1024)).includes("%PDF-")) {
        const path = `pdfs/paper-${index + 1}.pdf`;
        zip.file(path, bytes);
        bundled.set(url, path);
      }
    }
    if (!bundled.has(url) && pdf.mode === "local") throw new Error("A linked file is not a readable PDF. Check the folder or export without PDFs.");
    onProgress?.(++processed, unique.length, bundled.size);
  }
  if (!bundled.size) throw new Error("No matching PDFs were found on this server. Choose the local folder or a hosted folder instead.");
  for (const [index, url] of urls) {
    const path = bundled.get(url);
    if (path) paths.set(index, path);
  }
  zip.file(mapFilename, standaloneMap(data, paths, appearance));
  const archive = await zip.generateAsync({ type: "blob", streamFiles: true });
  return new File([archive], "research-map.zip", { type: "application/zip" });
}
