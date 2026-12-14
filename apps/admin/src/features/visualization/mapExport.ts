import type { VisualizationData } from "@research-vis/schema";
import { toMapPapers } from "./mapData";
import renderer from "./reference/map.js?raw";
import template from "./reference/map.html?raw";
import styles from "./reference/map.css?inline";

export const mapFilename = "research-map.html";

export function linkedPdfUrls(data: VisualizationData) {
  const paths = new Map<string, string>();
  for (const { files } of data.publications) {
    // Only the workbook loader's local object URLs are eligible for packaging.
    if (files.pdf?.startsWith("blob:") && !paths.has(files.pdf)) {
      paths.set(files.pdf, `pdfs/paper-${paths.size + 1}.pdf`);
    }
  }
  return paths;
}

export function standaloneMap(data: VisualizationData, paths = new Map<string, string>()) {
  // Regenerate public BibTeX from displayed fields. Original entries may contain
  // private notes or local paths. Never serialize the workbook or analysis cache.
  const papers = toMapPapers({
    ...data, publications: data.publications.map(paper => ({ ...paper, bibtex: undefined }))
  }).map(paper => ({ ...paper, pdf_url: paper.pdf_url ? paths.get(paper.pdf_url) : undefined }));
  const settings = { title: data.researcher.name, ...data.mapSettings };
  const payload = JSON.stringify({ papers, settings }).replace(/</g, "\\u003c");
  return `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Research publication map</title>
<style>body{margin:0;background:#f5f7f3}</style>
</head><body>
<div id="atlas"></div>
<template id="map"><style>${styles}</style>${template}</template>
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

export async function exportMap(data: VisualizationData, includePdfs: boolean) {
  if (!includePdfs) {
    return new File([standaloneMap(data)], mapFilename, { type: "text/html;charset=utf-8" });
  }
  const paths = linkedPdfUrls(data);
  if (!paths.size) throw new Error("Open the workbook’s folder to include linked PDFs.");
  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  zip.file(mapFilename, standaloneMap(data, paths));
  for (const [url, path] of paths) {
    const response = await fetch(url);
    const bytes = await response.arrayBuffer();
    if (!response.ok || !new TextDecoder().decode(bytes.slice(0, 1024)).includes("%PDF-")) {
      throw new Error("A linked file is not a readable PDF. Check the folder or export without PDFs.");
    }
    zip.file(path, bytes);
  }
  const archive = await zip.generateAsync({ type: "blob", streamFiles: true });
  return new File([archive], "research-map.zip", { type: "application/zip" });
}

export function embedCode(address: string) {
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    return "";
  }
  if (url.protocol !== "https:" || url.username || url.password) return "";
  const src = url.href.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
  return `<iframe src="${src}" title="Interactive research publication map" width="100%" height="1100" style="border:0;display:block" loading="lazy"></iframe>`;
}
