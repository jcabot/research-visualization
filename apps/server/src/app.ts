import cookieParser from "cookie-parser";
import express from "express";
import type { ErrorRequestHandler, Request, RequestHandler } from "express";
import rateLimit from "express-rate-limit";
import multer from "multer";
import { isValidOrcid, publicationSchema } from "@research-vis/schema";
import type { Publication, ResearcherProfile } from "@research-vis/schema";
import { z } from "zod";

import { AuthService, CSRF_COOKIE, credentialsSchema } from "./auth";
import {
  fetchScholarPublications,
  fetchScholarCitations,
  ImportError,
  mergePublications,
  normalizedTitleYear,
  parseBibtex,
  validateScholarProfileUrl
} from "./imports";
import { createEmptyWorkspace, FileStore, StoreConflictError } from "./storage";
import { mountPublicApp } from "./static";

export type AppOptions = {
  dataDir?: string;
  jwtSecret?: string;
  secureCookies?: boolean;
  fetcher?: typeof fetch;
  authRateLimit?: number;
  publicDir?: string;
};

const profileUpdateSchema = z.object({
  name: z.string().trim().max(200).optional(),
  scholarUrl: z.string().trim().max(2_000).optional(),
  orcid: z.string().trim().max(100).optional(),
  homepage: z.union([z.literal(""), z.string().url().max(2_000)]).optional()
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
  const store = new FileStore(options.dataDir);
  await store.initialize();
  const jwtSecret = options.jwtSecret ?? process.env.JWT_SECRET;
  if (!jwtSecret) {
    throw new Error("JWT_SECRET is required");
  }
  const auth = new AuthService(store, jwtSecret, options.secureCookies);
  const fetcher = options.fetcher ?? fetch;
  const app = express();

  app.disable("x-powered-by");
  app.set("trust proxy", 1);
  app.use(express.json({ limit: "1mb" }));
  app.use(cookieParser());

  app.get("/api/health", (_request, response) => {
    response.json({ ok: true });
  });

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: options.authRateLimit ?? 20,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { error: "Too many authentication attempts; try again later" }
  });

  app.post("/api/auth/signup", authLimiter, async (request, response, next) => {
    try {
      const credentials = credentialsSchema.parse(request.body);
      const existing = await store.findUserByEmail(credentials.email);
      if (existing) {
        response.status(409).json({ error: "An account with this email already exists" });
        return;
      }
      const passwordHash = await auth.hashPassword(credentials.password);
      const user = await store.createUser(credentials.email, passwordHash);
      const csrfToken = auth.setSession(response, user);
      response.status(201).json({
        user: publicUser(user),
        csrfToken
      });
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/auth/login", authLimiter, async (request, response, next) => {
    try {
      const credentials = credentialsSchema.parse(request.body);
      const user = await store.findUserByEmail(credentials.email);
      const passwordMatches = user
        ? await auth.verifyPassword(credentials.password, user.passwordHash)
        : await auth.verifyPassword(
          credentials.password,
          "$2b$12$1JqM6vJkWq1Rb5PZVQPRye8FbQ3FBdRkY6HSGjkhEhvdYkv3Qlybq"
        );
      if (!user || !passwordMatches) {
        response.status(401).json({ error: "Invalid email or password" });
        return;
      }
      const csrfToken = auth.setSession(response, user);
      response.json({
        user: publicUser(user),
        csrfToken
      });
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/auth/me", auth.requireAuth, async (request, response, next) => {
    try {
      const user = await store.findUserByUid(requiredUid(request));
      if (!user) {
        response.status(401).json({ error: "Authentication required" });
        return;
      }
      const existingCsrf = request.cookies?.[CSRF_COOKIE] as string | undefined;
      const csrfToken = auth.ensureCsrfCookie(response, existingCsrf);
      response.json({ user: publicUser(user), csrfToken });
    } catch (error) {
      next(error);
    }
  });

  app.post(
    "/api/auth/logout",
    auth.requireAuth,
    auth.requireCsrf,
    (_request, response) => {
      auth.clearSession(response);
      response.status(204).end();
    }
  );

  app.use("/api/workspace", auth.requireAuth);
  app.use("/api/imports", auth.requireAuth);
  app.use("/api/workspace", mutatingRequestOnly(auth.requireCsrf));
  app.use("/api/imports", mutatingRequestOnly(auth.requireCsrf));

  app.get("/api/workspace", async (request, response, next) => {
    try {
      response.json(await store.getWorkspace(requiredUid(request)));
    } catch (error) {
      next(error);
    }
  });

  app.put("/api/workspace/profile", async (request, response, next) => {
    try {
      const update = profileUpdateSchema.parse(request.body);
      validateProfileUpdate(update);
      const workspace = await store.updateWorkspace(requiredUid(request), (current) => ({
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
      const workspace = await store.updateWorkspace(requiredUid(request), (current) => ({
        ...current,
        publications: current.publications.map((publication) => {
          if (publication.id !== request.params.id) {
            return publication;
          }
          publicationFound = true;
          return publicationSchema.parse({ ...publication, ...update });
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

  app.delete("/api/workspace/publications", async (request, response, next) => {
    try {
      const uid = requiredUid(request);
      const workspace = await store.updateWorkspace(uid, (current) => ({
        ...createEmptyWorkspace(),
        profile: current.profile
      }));
      await store.clearPdfs(uid);
      response.json(workspace);
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/imports/scholar", async (request, response, next) => {
    const uid = requiredUid(request);
    try {
      const workspace = await store.getWorkspace(uid);
      const savedUrl = workspace.profile.scholarUrl;
      if (!savedUrl) {
        response.status(400).json({ error: "Save a Google Scholar profile URL first" });
        return;
      }

      await store.updateWorkspace(uid, (current) => ({
        ...current,
        collectionStatus: "collecting",
        error: null
      }));
      const incoming = await fetchScholarPublications(savedUrl, fetcher);
      const runAt = new Date().toISOString();
      let counts = { imported: 0, existing: 0, duplicates: 0 };
      const updated = await store.updateWorkspace(uid, (current) => {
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
        await store.updateWorkspace(uid, (current) => ({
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
      const uid = requiredUid(request);
      const workspace = await store.getWorkspace(uid);
      const incoming = parseBibtex(request.file.buffer.toString("utf8"), workspace.profile.scholarUrl || "https://scholar.google.com");
      let counts = { imported: 0, existing: 0, duplicates: 0 };
      const updated = await store.updateWorkspace(uid, (current) => {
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

  app.post("/api/imports/citations", async (request, response, next) => {
    const uid = requiredUid(request);
    try {
      const workspace = await store.getWorkspace(uid);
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
      const updated = await store.updateWorkspace(uid, (current) => ({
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
      try { await store.updateWorkspace(uid, (current) => ({ ...current, collectionStatus: "error", error: error instanceof Error ? error.message : "Citation collection failed" })); } catch {}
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
        if (
          request.file.mimetype !== "application/pdf"
          || request.file.buffer.subarray(0, 5).toString("ascii") !== "%PDF-"
        ) {
          response.status(415).json({ error: "Uploaded file must be a valid PDF" });
          return;
        }

        const uid = requiredUid(request);
        const publicationId = requiredParam(request, "id");
        const current = await store.getWorkspace(uid);
        if (!current.publications.some((publication) => publication.id === publicationId)) {
          response.status(404).json({ error: "Publication not found" });
          return;
        }
        await store.writePdf(uid, publicationId, request.file.buffer);
        const workspace = await store.updateWorkspace(uid, (latest) => ({
          ...latest,
          publications: latest.publications.map((publication) => publication.id === publicationId
            ? {
              ...publication,
              files: {
                ...publication.files,
                pdf: `/api/workspace/publications/${publicationId}/pdf`
              },
              statuses: {
                ...publication.statuses,
                pdf: "uploaded"
              }
            }
            : publication)
        }));
        response.status(201).json({
          publication: workspace.publications.find(
            (publication) => publication.id === publicationId
          )
        });
      } catch (error) {
        next(error);
      }
    }
  );

  app.get("/api/workspace/publications/:id/pdf", async (request, response, next) => {
    try {
      const uid = requiredUid(request);
      const publicationId = requiredParam(request, "id");
      const workspace = await store.getWorkspace(uid);
      if (!workspace.publications.some((publication) => publication.id === publicationId)) {
        response.status(404).json({ error: "Publication not found" });
        return;
      }
      const pdf = await store.readPdf(uid, publicationId);
      if (!pdf) {
        response.status(404).json({ error: "PDF not found" });
        return;
      }
      response
        .type("application/pdf")
        .set("Content-Disposition", `inline; filename="${publicationId}.pdf"`)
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

function publicUser(user: { uid: string; email: string; createdAt: string }) {
  return {
    uid: user.uid,
    email: user.email,
    createdAt: user.createdAt
  };
}

function requiredUid(request: Request): string {
  if (!request.user) {
    throw new Error("Authenticated request is missing a user");
  }
  return request.user.uid;
}

function requiredParam(request: Request, name: string): string {
  const value = request.params[name];
  if (typeof value !== "string") {
    throw new Error(`Missing route parameter: ${name}`);
  }
  return value;
}

function mutatingRequestOnly(handler: RequestHandler): RequestHandler {
  return (request, response, next) => {
    if (request.method === "GET" || request.method === "HEAD" || request.method === "OPTIONS") {
      next();
      return;
    }
    handler(request, response, next);
  };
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
  if (error instanceof StoreConflictError) {
    response.status(409).json({ error: error.message });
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
