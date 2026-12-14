import express from "express";
import type { ErrorRequestHandler, Request, RequestHandler } from "express";
import multer from "multer";
import { createEmptyWorkspace, isValidOrcid, publicationSchema } from "@research-vis/schema";
import type { Publication, ResearcherProfile } from "@research-vis/schema";
import { z } from "zod";

import {
  firstPageText,
  fetchPublicationPdf,
  fetchScholarPublications,
  fetchScholarCitations,
  findPdfCandidates,
  ImportError,
  mergePublications,
  normalizedTitleYear,
  parseBibtex,
  validateScholarProfileUrl
} from "./imports";
import { FileStore } from "./storage";
import { mountPublicApp } from "./static";
import { publicationMapImport, type AnalyzeMap } from "./publicationMapImport";

export type AppOptions = {
  workspaceFile?: string;
  readOnly?: boolean;
  fetcher?: typeof fetch;
  publicDir?: string;
  analyzeMap?: AnalyzeMap;
};

const profileUpdateSchema = z.object({
  name: z.string().trim().max(200).optional(),
  scholarUrl: z.string().trim().max(2_000).optional(),
  orcid: z.string().trim().max(100).optional(),
  homepage: z.union([z.literal(""), z.string().url().max(2_000)]).optional()
}).strict();

const pdfCandidateRequestSchema = z.object({
  orcid: z.string().trim().max(100).optional(),
  scholarUrl: z.string().trim().max(2_000).optional(),
  websites: z.array(z.string().trim().max(2_000)).max(5).optional(),
  works: z.array(z.object({
    key: z.string().trim().min(1).max(300),
    title: z.string().trim().max(2_000),
    doi: z.string().trim().max(500).optional(),
    authors: z.array(z.string().trim().min(1).max(300)).max(50).optional()
  }).strict()).max(2_000)
}).strict();

const publicationUpdateSchema = publicationSchema.pick({
  title: true,
  authors: true,
  year: true,
  venue: true,
  type: true,
  subtype: true,
  doi: true,
  citation_count: true,
  abstract: true,
  keywords: true,
  funding: true
}).partial().strict();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    files: 1,
    fileSize: 25 * 1024 * 1024
  }
});

const bibtexUpload = multer({ storage: multer.memoryStorage(), limits: { files: 1, fileSize: 10 * 1024 * 1024 } });

export async function createApp(options: AppOptions = {}): Promise<express.Express> {
  const store = new FileStore(options.workspaceFile);
  const importEnabled = !options.readOnly;
  const fetcher = options.fetcher ?? fetch;
  const app = express();

  app.disable("x-powered-by");
  app.get("/api/health", (_request, response) => {
    response.json({ ok: true, importEnabled });
  });

  app.use("/api", (request, response, next) => {
    // Local editing must be accessed through the loopback host, including through Vite's proxy.
    if (importEnabled && !isLoopbackHost(request.hostname)) {
      response.status(403).json({ error: "The local workspace requires a loopback host" });
      return;
    }
    const read = request.method === "GET" || request.method === "HEAD" || request.method === "OPTIONS";
    if (!read && (!importEnabled || request.get("X-Research-Atlas") !== "1")) {
      response.status(403).json({ error: importEnabled ? "Local edit header required" : "This deployment is read-only" });
      return;
    }
    next();
  });
  app.use(express.json({ limit: "1mb" }));

  app.get("/api/dataset", async (request, response, next) => {
    try {
      const portable = request.query.download === "1";
      const dataset = await store.getDataset(portable);
      if (portable) response.attachment("publications.json");
      response.json(dataset);
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/workspace", async (_request, response, next) => {
    if (!importEnabled) {
      response.status(403).json({ error: "This deployment is read-only" });
      return;
    }
    try {
      response.json(await store.getWorkspace());
    } catch (error) {
      next(error);
    }
  });

  app.put("/api/workspace/profile", async (request, response, next) => {
    try {
      const update = profileUpdateSchema.parse(request.body);
      validateProfileUpdate(update);
      const workspace = await store.updateWorkspace((current) => ({
        ...current,
        profile: {
          ...current.profile,
          ...update
        }
      }));
      response.json({ profile: workspace.profile });
    } catch (error) {
      next(error);
    }
  });

  app.patch("/api/workspace/publications/:id", async (request, response, next) => {
    try {
      const update = publicationUpdateSchema.parse(request.body);
      if (Object.keys(update).length === 0) {
        response.status(400).json({ error: "At least one editable field is required" });
        return;
      }
      let publicationFound = false;
      const workspace = await store.updateWorkspace((current) => ({
        ...current,
        publications: current.publications.map((publication) => {
          if (publication.id !== request.params.id) {
            return publication;
          }
          publicationFound = true;
          return publicationSchema.parse({
            ...publication,
            ...update,
            total_citations: update.citation_count ?? publication.total_citations
          });
        })
      }));
      if (!publicationFound) {
        response.status(404).json({ error: "Publication not found" });
        return;
      }
      response.json({
        publication: workspace.publications.find(
          (publication) => publication.id === request.params.id
        )
      });
    } catch (error) {
      next(error);
    }
  });

  app.delete("/api/workspace/publications", async (_request, response, next) => {
    try {
      const workspace = await store.updateWorkspace(async (current) => {
        await Promise.all(current.publications
          .filter((publication) => publication.statuses.pdf === "uploaded")
          .map((publication) => store.deletePdf(publication.id)));
        return { ...createEmptyWorkspace(), profile: current.profile };
      });
      response.json(workspace);
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/imports/scholar", async (_request, response, next) => {
    try {
      const workspace = await store.getWorkspace();
      const savedUrl = workspace.profile.scholarUrl;
      if (!savedUrl) {
        response.status(400).json({ error: "Save a Google Scholar profile URL first" });
        return;
      }

      await store.updateWorkspace((current) => ({
        ...current,
        collectionStatus: "collecting",
        error: null
      }));
      const incoming = await fetchScholarPublications(savedUrl, fetcher);
      const runAt = new Date().toISOString();
      let counts = { imported: 0, existing: 0, duplicates: 0 };
      const updated = await store.updateWorkspace((current) => {
        const merged = mergePublications(current.publications, incoming);
        counts = { imported: merged.imported, existing: merged.existing, duplicates: merged.duplicates };
        return {
          ...current,
          publications: merged.publications,
          collectionStatus: "done",
          error: null,
          collectionLog: [
            ...current.collectionLog,
            `${runAt}: scholar imported ${merged.imported}, existing ${merged.existing}, duplicates ${merged.duplicates}`
          ].slice(-50),
          lastImports: {
            scholar: runAt
          }
        };
      });
      response.json({
        source: "scholar",
        imported: counts.imported,
        existing: counts.existing,
        duplicates: counts.duplicates,
        total: updated.publications.length,
        lastRun: runAt
      });
    } catch (error) {
      try {
        await store.updateWorkspace((current) => ({
          ...current,
          collectionStatus: "error",
          error: error instanceof Error ? error.message : "Import failed"
        }));
      } catch {
        // Preserve the original import error.
      }
      next(error);
    }
  });

  app.post("/api/imports/bibtex", bibtexUpload.single("bibtex"), async (request, response, next) => {
    try {
      if (!request.file) {
        response.status(400).json({ error: "A BibTeX file is required in the bibtex form field" });
        return;
      }
      const workspace = await store.getWorkspace();
      const incoming = parseBibtex(request.file.buffer.toString("utf8"), workspace.profile.scholarUrl || "https://scholar.google.com");
      let counts = { imported: 0, existing: 0, duplicates: 0 };
      const updated = await store.updateWorkspace((current) => {
        const merged = mergePublications(current.publications, incoming);
        counts = { imported: merged.imported, existing: merged.existing, duplicates: merged.duplicates };
        return {
          ...current, publications: merged.publications, collectionStatus: "done", error: null,
          collectionLog: [...current.collectionLog, `${new Date().toISOString()}: BibTeX imported ${merged.imported}, existing ${merged.existing}, duplicates ${merged.duplicates}`].slice(-50)
        };
      });
      response.status(201).json({ source: "bibtex", ...counts, total: updated.publications.length });
    } catch (error) { next(error); }
  });

  app.post("/api/imports/pdf-first-page", upload.single("pdf"), async (request, response) => {
    const bytes = request.file?.buffer;
    if (!bytes?.subarray(0, 1024).includes("%PDF-")) {
      response.status(400).json({ error: "Select a valid PDF." });
      return;
    }
    const controller = new AbortController();
    response.once("close", () => controller.abort());
    try {
      const text = await firstPageText(bytes, controller.signal);
      response.json({ text });
    } catch {
      if (!controller.signal.aborted) response.status(422).json({ error: "Could not read the first page. Choose a paper manually." });
    }
  });

  app.post("/api/imports/pdf", async (request, response, next) => {
    try {
      const body = z.object({ url: z.string().trim().min(1).max(2_000) }).strict().parse(request.body);
      const pdf = await fetchPublicationPdf(body.url, fetcher);
      response.type("application/pdf").send(Buffer.from(pdf));
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/imports/pdf-candidates", async (request, response, next) => {
    try {
      const body = pdfCandidateRequestSchema.parse(request.body);
      validateProfileUpdate({ orcid: body.orcid, scholarUrl: body.scholarUrl });
      const warnings: string[] = [];
      const pdfs = await findPdfCandidates({
        orcid: body.orcid ?? "",
        scholarUrl: body.scholarUrl ?? "",
        websites: body.websites ?? []
      }, body.works, fetcher, warnings);
      response.json({ pdfs, warnings });
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/imports/publication-map", publicationMapImport(options.analyzeMap));

  app.post("/api/imports/citations", async (request, response, next) => {
    try {
      const workspace = await store.getWorkspace();
      if (!workspace.publications.length) {
        response.status(400).json({ error: "Import publications before collecting citations" });
        return;
      }
      const collected = await Promise.all(workspace.publications.map(async (publication) => ({
        id: publication.id,
        citing: await fetchScholarCitations(publication, fetcher)
      })));
      const knownByTitleYear = new Map(workspace.publications.map((publication) => [normalizedTitleYear(publication.title, publication.year), publication.id]));
      const edges = collected.flatMap(({ id: targetId, citing }) => citing.flatMap((record) => {
        if (record.year === null) return [];
        const sourceId = knownByTitleYear.get(normalizedTitleYear(record.title, record.year));
        return sourceId ? [{
          id: `${sourceId}__${targetId}`, source_publication_id: sourceId, target_publication_id: targetId,
          matched_reference_text: record.title, match_confidence: "high" as const, match_method: "title" as const
        }] : [];
      }));
      const now = new Date().toISOString();
      const updated = await store.updateWorkspace((current) => ({
        ...current,
        publications: current.publications.map((publication) => {
          const result = collected.find((item) => item.id === publication.id);
          const citedPublications = edges
            .filter((edge) => edge.source_publication_id === publication.id)
            .map((edge) => current.publications.find((item) => item.id === edge.target_publication_id))
            .filter((item): item is Publication => Boolean(item))
            .map((item) => ({ title: item.title, authors: item.authors, year: item.year, venue: item.venue }));
          return result ? {
            ...publication,
            citing_publications: result.citing,
            cited_publications: citedPublications,
            citation_count: result.citing.length
          } : publication;
        }),
        citationEdges: edges,
        collectionStatus: "done", error: null,
        collectionLog: [...current.collectionLog, `${now}: collected citation records for ${collected.length} publications`].slice(-50)
      }));
      response.json({ publications: updated.publications.length, citationEdges: edges.length, collectedAt: now });
    } catch (error) {
      try { await store.updateWorkspace((current) => ({ ...current, collectionStatus: "error", error: error instanceof Error ? error.message : "Citation collection failed" })); } catch {}
      next(error);
    }
  });

  app.post(
    "/api/workspace/publications/:id/pdf",
    upload.single("pdf"),
    async (request, response, next) => {
      try {
        if (!request.file) {
          response.status(400).json({ error: "A PDF file is required in the pdf form field" });
          return;
        }
        const { mimetype, buffer } = request.file;
        if (mimetype !== "application/pdf" || buffer.subarray(0, 5).toString("ascii") !== "%PDF-") {
          response.status(415).json({ error: "Uploaded file must be a valid PDF" });
          return;
        }

        const publicationId = requiredParam(request, "id");
        const workspace = await store.updateWorkspace(async (current) => {
          if (!current.publications.some((publication) => publication.id === publicationId)) return current;
          await store.writePdf(publicationId, buffer);
          return {
            ...current,
            publications: current.publications.map((publication) => publication.id === publicationId
              ? {
                ...publication,
                files: { ...publication.files, pdf: store.pdfReference(publicationId) },
                statuses: { ...publication.statuses, pdf: "uploaded" }
              }
              : publication)
          };
        });
        const publication = workspace.publications.find((item) => item.id === publicationId);
        if (!publication) {
          response.status(404).json({ error: "Publication not found" });
          return;
        }
        response.status(201).json({ publication });
      } catch (error) {
        next(error);
      }
    }
  );

  app.get("/api/workspace/publications/:id/pdf", async (request, response, next) => {
    try {
      const publicationId = requiredParam(request, "id");
      const dataset = await store.getDataset(true);
      const publication = dataset.publications.find((publication) => publication.id === publicationId);
      if (!publication) {
        response.status(404).json({ error: "Publication not found" });
        return;
      }
      const pdf = publication.files.pdf ? await store.readPdf(publication.files.pdf) : null;
      if (!pdf) {
        response.status(404).json({ error: "PDF not found" });
        return;
      }
      response
        .type("application/pdf")
        .set("Content-Disposition", "inline")
        .send(pdf);
    } catch (error) {
      next(error);
    }
  });

  mountPublicApp(app, options.publicDir);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

function validateProfileUpdate(update: Partial<ResearcherProfile>): void {
  if (update.orcid !== undefined && !isValidOrcid(update.orcid)) {
    throw new ImportError(
      "ORCID must be empty or a valid ORCID iD (0000-0000-0000-000X)",
      400
    );
  }
  if (update.scholarUrl) {
    validateScholarProfileUrl(update.scholarUrl);
  }
}

export function isLoopbackHost(host: string): boolean {
  return ["127.0.0.1", "localhost", "::1", "[::1]"].includes(host);
}

function requiredParam(request: Request, name: string): string {
  const value = request.params[name];
  if (typeof value !== "string") {
    throw new Error(`Missing route parameter: ${name}`);
  }
  return value;
}

const notFoundHandler: RequestHandler = (_request, response) => {
  response.status(404).json({ error: "Not found" });
};

const errorHandler: ErrorRequestHandler = (error, _request, response, _next) => {
  if (error instanceof z.ZodError) {
    response.status(400).json({
      error: "Invalid request",
      details: error.issues.map((issue) => ({
        path: issue.path.join("."),
        message: issue.message
      }))
    });
    return;
  }
  if (error instanceof ImportError) {
    response.status(error.status).json({ error: error.message });
    return;
  }
  if (error instanceof multer.MulterError) {
    response.status(error.code === "LIMIT_FILE_SIZE" ? 413 : 400).json({ error: error.message });
    return;
  }
  console.error(error);
  response.status(500).json({ error: "Internal server error" });
};
