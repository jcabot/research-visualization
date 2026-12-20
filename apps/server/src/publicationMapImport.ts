import { spawn } from "node:child_process";
import { mkdir, mkdtemp, readFile, rename, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { visualizationDataSchema, type VisualizationData } from "@research-vis/schema";
import type { RequestHandler } from "express";
import multer from "multer";

import { ImportError } from "./imports";

const script = fileURLToPath(new URL("../../../tools/publication-map/import_dataset.py", import.meta.url));
const maxFiles = 2_000;
const maxRequestSize = 512 * 1024 * 1024;

type CitationMode = "auto" | "pdf" | "incremental" | "prepare";

export type AnalyzeMap = (folder: string, signal: AbortSignal, mode: CitationMode) => Promise<VisualizationData>;

export function publicationMapImport(analyze: AnalyzeMap = runAnalyzer): RequestHandler {
  return async (request, response, next) => {
    if (Number(request.get("content-length")) > maxRequestSize) {
      next(new ImportError("The folder exceeds the 512 MB analysis limit.", 413));
      return;
    }

    const controller = new AbortController();
    response.once("close", () => controller.abort());
    let temporary: string | undefined;
    try {
      temporary = await mkdtemp(path.join(tmpdir(), "research-atlas-analysis-"));
      const staging = path.join(temporary, "uploads");
      const sources = path.join(temporary, "sources");
      const upload = multer({
        dest: staging,
        limits: { files: maxFiles, fileSize: 25 * 1024 * 1024, fields: 2 }
      }).array("files", maxFiles);
      await new Promise<void>((resolve, reject) => {
        upload(request, response, (error: unknown) => error ? reject(error) : resolve());
      });

      const files = Array.isArray(request.files) ? request.files : [];
      const names = inputPaths(request.body?.paths, files.length);
      const mode = citationMode(request.body?.citationMode);
      if (files.reduce((size, file) => size + file.size, 0) > maxRequestSize) {
        throw new ImportError("The folder exceeds the 512 MB analysis limit.", 413);
      }
      for (const [index, name] of names.entries()) {
        const destination = path.join(sources, ...name.split("/"));
        await mkdir(path.dirname(destination), { recursive: true });
        await rename(files[index].path, destination);
      }
      const dataset = await analyze(sources, controller.signal, mode);
      if (!controller.signal.aborted) response.json(dataset);
    } catch (error) {
      if (!controller.signal.aborted) next(error);
    } finally {
      if (temporary) await rm(temporary, { recursive: true, force: true }).catch(console.error);
    }
  };
}

function citationMode(value: unknown): CitationMode {
  if (value === undefined || value === "auto") return "auto";
  if (value === "pdf" || value === "incremental" || value === "prepare") return value;
  throw new ImportError("Choose a valid citation link source.", 400);
}

function inputPaths(manifest: unknown, fileCount: number): string[] {
  let names: unknown;
  try {
    if (typeof manifest === "string") names = JSON.parse(manifest);
  } catch {
    // Malformed manifests are handled below.
  }
  if (!Array.isArray(names) || names.length !== fileCount || !names.every(validInputPath)
    || new Set(names.map((name) => name.toLowerCase())).size !== fileCount) {
    throw new ImportError("The selected folder contains invalid or duplicate file paths.", 400);
  }
  if (!names.includes("publications.bib")) {
    throw new ImportError("Analysis needs publications.bib.", 400);
  }
  return names;
}

function validInputPath(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 500) return false;
  if (!["publications.bib", "publications.xlsx", "publication-map.json"].includes(value) && !/\.pdf$/i.test(value)) return false;
  return value.split("/").every((part) => part.length > 0 && !/[ .]$/.test(part)
    && !/[:\\<>|"*?\x00-\x1f]/.test(part)
    && !/^(?:CON|PRN|AUX|NUL|COM[0-9]|LPT[0-9])(?:\.|$)/i.test(part));
}

export function runAnalyzerProcess(executable: string, args: string[], signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(executable, args, {
      stdio: ["ignore", "ignore", "pipe"],
      env: { ...process.env, PYTHONUTF8: "1" },
      timeout: 5 * 60 * 1000,
      windowsHide: true,
      signal
    });
    // Large PDF collections can emit megabytes of font warnings. Drain stderr
    // continuously and retain only the tail for the analyzer's final diagnostic.
    let tail = "";
    child.stderr.setEncoding("utf8");
    child.stderr.on("data", (chunk: string) => { tail = (tail + chunk).slice(-16_384); });
    const setupError = () => new ImportError("Set up Python and run python -m pip install -r tools/publication-map/requirements.txt to enable analysis.", 503);
    child.once("error", (error: NodeJS.ErrnoException) => {
      reject(error.code === "ENOENT" ? setupError() : error);
    });
    child.once("close", (code) => {
      if (code === 0) return resolve();
      if (child.killed) return reject(new ImportError("Analysis timed out.", 504));
      const diagnostic = tail.match(/^publication-map: (.+)$/m);
      if (diagnostic) return reject(new ImportError(diagnostic[1], 400));
      if (tail.includes("ModuleNotFoundError")) return reject(setupError());
      reject(new ImportError("The Publication Map analyzer could not process this folder.", 500));
    });
  });
}

const runAnalyzer: AnalyzeMap = async (folder, signal, mode) => {
  const executable = process.env.PUBLICATION_MAP_PYTHON ?? (process.platform === "win32" ? "python" : "python3");
  const args = [script, folder, "--output", folder, "--source-bib"];
  if (mode === "pdf" || mode === "incremental") args.push("--infer-citations");
  if (mode === "incremental") args.push("--incremental");
  if (mode === "prepare") args.push("--metadata-only");
  await runAnalyzerProcess(executable, args, signal);
  return visualizationDataSchema.parse(JSON.parse(await readFile(path.join(folder, "publications.json"), "utf8")));
};
