import { randomUUID } from "node:crypto";
import { mkdir, readFile, realpath, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { homedir } from "node:os";

import { createEmptyWorkspace, visualizationSourceSchema, workspaceSchema } from "@research-vis/schema";
import type { VisualizationData, Workspace } from "@research-vis/schema";

const PUBLICATION_ID = /^[A-Za-z0-9_-]{1,128}$/;

export class FileStore {
  private readonly workspacePath: string;
  private readonly pdfDir: string;
  private operationQueue: Promise<void> = Promise.resolve();

  constructor(workspaceFile = path.join(homedir(), ".research-atlas", "workspace.json")) {
    this.workspacePath = path.resolve(workspaceFile);
    const directory = path.dirname(this.workspacePath);
    const legacyWorkspace = path.basename(this.workspacePath) === "workspace.json"
      && /^[0-9a-f-]{36}$/.test(path.basename(directory))
      && path.basename(path.dirname(directory)) === "workspaces";
    this.pdfDir = legacyWorkspace ? path.join(directory, "pdfs") : `${this.workspacePath}.pdfs`;
  }

  async getWorkspace(): Promise<Workspace> {
    return workspaceSchema.parse(await this.readWorkspaceFile());
  }

  async getDataset(portable = false): Promise<VisualizationData> {
    const data = visualizationSourceSchema.parse(await this.readWorkspaceFile());
    return {
      ...data,
      publications: data.publications.map((publication) => {
        const { id, files } = publication;
        const api = `/api/workspace/publications/${encodeURIComponent(id)}/pdf`;
        const relative = files.pdf === api && PUBLICATION_ID.test(id) ? this.pdfReference(id) : files.pdf;
        if (!relative || !this.localPdfPath(relative)) return publication;
        return { ...publication, files: { ...files, pdf: portable ? relative : api } };
      })
    };
  }

  private async readWorkspaceFile(): Promise<unknown> {
    try {
      const contents = await readFile(this.workspacePath, "utf8");
      return JSON.parse(contents.replace(/^\uFEFF/, ""));
    } catch (error) {
      if (!isMissingFile(error)) {
        throw error;
      }
      return createEmptyWorkspace();
    }
  }

  async updateWorkspace(
    update: (workspace: Workspace) => Workspace | Promise<Workspace>
  ): Promise<Workspace> {
    return this.exclusive(async () => {
      const current = await this.getWorkspace();
      const next = workspaceSchema.parse(await update(current));
      await this.atomicWriteJson(this.workspacePath, next);
      return next;
    });
  }

  async writePdf(publicationId: string, contents: Buffer): Promise<void> {
    const filename = this.safePublicationId(publicationId);
    await mkdir(this.pdfDir, { recursive: true });
    await this.atomicWrite(this.pdfPath(filename), contents);
  }

  pdfReference(publicationId: string): string {
    return `${encodeURIComponent(path.basename(this.pdfDir))}/${this.safePublicationId(publicationId)}.pdf`;
  }

  async readPdf(reference: string): Promise<Buffer | null> {
    const filename = this.localPdfPath(reference);
    if (!filename) return null;
    try {
      const [folder, resolved] = await Promise.all([
        realpath(path.dirname(this.workspacePath)),
        realpath(filename)
      ]);
      return isInside(folder, resolved) ? await readFile(resolved) : null;
    } catch (error) {
      if (isMissingFile(error)) {
        return null;
      }
      throw error;
    }
  }

  private localPdfPath(reference: string): string | undefined {
    try {
      const filename = decodeURIComponent(reference);
      if (path.isAbsolute(filename) || /[:\\\x00-\x1f]/.test(filename) || path.extname(filename).toLowerCase() !== ".pdf") {
        return undefined;
      }
      const folder = path.dirname(this.workspacePath);
      const resolved = path.resolve(folder, filename);
      return isInside(folder, resolved) ? resolved : undefined;
    } catch {
      return undefined;
    }
  }

  async deletePdf(publicationId: string): Promise<void> {
    await rm(this.pdfPath(this.safePublicationId(publicationId)), { force: true });
  }

  private async exclusive<T>(operation: () => Promise<T>): Promise<T> {
    const preceding = this.operationQueue;
    let release: () => void = () => undefined;
    this.operationQueue = new Promise<void>((resolve) => {
      release = resolve;
    });
    await preceding;
    try {
      return await operation();
    } finally {
      release();
    }
  }

  private async atomicWriteJson(filename: string, value: unknown): Promise<void> {
    await this.atomicWrite(filename, Buffer.from(`${JSON.stringify(value, null, 2)}\n`));
  }

  private async atomicWrite(filename: string, value: Buffer): Promise<void> {
    await mkdir(path.dirname(filename), { recursive: true });
    const temporary = `${filename}.${process.pid}.${randomUUID()}.tmp`;
    try {
      await writeFile(temporary, value, { mode: 0o600 });
      await rename(temporary, filename);
    } catch (error) {
      await rm(temporary, { force: true });
      throw error;
    }
  }

  private pdfPath(publicationId: string): string {
    return path.join(this.pdfDir, `${publicationId}.pdf`);
  }

  private safePublicationId(publicationId: string): string {
    if (!PUBLICATION_ID.test(publicationId)) {
      throw new Error("Invalid publication ID");
    }
    return publicationId;
  }
}

function isInside(folder: string, filename: string): boolean {
  const relative = path.relative(folder, filename);
  return relative !== "" && relative !== ".." && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
}

function isMissingFile(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}
