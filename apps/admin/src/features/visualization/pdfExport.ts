import type { VisualizationData } from "@research-vis/schema";

export type PdfMode = "none" | "local" | "server" | "hosted";
export type PdfReferences = ReadonlyMap<number, string>;

// The chosen URL already denotes the PDF directory. Preserve subdirectories
// inside pdfs/ without publishing a machine path or duplicating that prefix.
function relativePdf(reference: string, id: string) {
  if (/^[\w-]{1,128}$/.test(id) && reference === `/api/workspace/publications/${id}/pdf`) {
    return { path: id + ".pdf", server: reference };
  }
  try {
    const remote = /^https?:\/\//i.test(reference) ? new URL(reference) : undefined;
    const sameServer = remote && remote.origin === globalThis.location?.origin && remote.pathname.startsWith("/pdfs/");
    const path = remote && !sameServer ? remote.pathname.split("/").at(-1)! :
      (remote?.pathname ?? reference).replace(/^\.?\//, "");
    if (!remote && reference.startsWith("/") && !reference.startsWith("/pdfs/")) return;
    const parts = path.split("/").map(part => decodeURIComponent(part.replace(/%(?![\da-f]{2})/gi, "%25")));
    if (parts.some(part => !part || part === "." || part === ".." || /[\\/:\x00-\x1f]/.test(part))) return;
    if (!/\.pdf$/i.test(parts.at(-1)!)) return;
    const inFolder = parts[0] === "pdfs";
    const relative = (inFolder ? parts.slice(1) : parts.slice(-1)).map(encodeURIComponent).join("/");
    const server = !remote || sameServer ? "/pdfs/" + relative : undefined;
    return { path: relative, server };
  } catch {
    return;
  }
}

export function hostedFolder(address: string) {
  try {
    const url = new URL(address);
    if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash ||
        /[?#\\]/.test(address) || /\.pdf\/?$/i.test(url.pathname)) return;
    if (url.hostname === "github.com") {
      const repo = url.pathname.match(/^\/([\w-]+)\/([\w.-]+)(?:\/tree\/([^/]+(?:\/.*)?))?\/?$/);
      if (!repo) return;
      const [, owner, name, tree = "main/pdfs"] = repo;
      url.pathname = `/${owner}/${name}/blob/${tree}`;
    }
    return url.href.replace(/\/+$/, "") + "/";
  } catch {
    return;
  }
}

export function pdfSources(data: VisualizationData, references: PdfReferences) {
  const local = new Map<number, string>();
  const server = new Map<number, string>();
  const hosted = new Map<number, string>();
  data.publications.forEach(({ files, id }, index) => {
    if (files.pdf?.startsWith("blob:")) local.set(index, files.pdf);
    const reference = references.get(index);
    if (!reference) return;
    const pdf = relativePdf(reference, id);
    if (pdf?.server) server.set(index, pdf.server);
    if (pdf) hosted.set(index, pdf.path);
  });
  return { local, server, hosted };
}
