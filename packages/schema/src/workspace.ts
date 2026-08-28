import { z } from "zod";

import { citationEdgeSchema } from "./graph";
import { fundingRecordSchema, publicationSchema } from "./publication";

export const researcherProfileSchema = z.object({
  name: z.string(),
  dblpUrl: z.string(),
  scholarUrl: z.string(),
  orcid: z.string(),
  homepage: z.string()
});

export const reviewIssueSchema = z.object({
  id: z.string().min(1),
  publicationId: z.string().min(1),
  field: z.string(),
  dblpValue: z.string().optional(),
  scholarValue: z.string().optional(),
  suggestedValue: z.string().optional(),
  resolution: z.string().optional()
});

export const stageIdSchema = z.enum(["profiles", "collect", "review", "analyze", "export"]);
export const stageStatusSchema = z.enum(["pending", "ready", "active", "complete", "error"]);
export const collectionStatusSchema = z.enum(["idle", "collecting", "done", "error"]);

export const workspaceSchema = z.object({
  profile: researcherProfileSchema,
  publications: z.array(publicationSchema),
  fundingRecords: z.array(fundingRecordSchema),
  citationEdges: z.array(citationEdgeSchema),
  reviewIssues: z.array(reviewIssueSchema),
  stages: z.record(stageIdSchema, stageStatusSchema),
  collectionLog: z.array(z.string()),
  collectionStatus: collectionStatusSchema,
  error: z.string().nullable(),
  lastImports: z.object({
    dblp: z.string().optional(),
    scholar: z.string().optional()
  })
});

export type ResearcherProfile = z.infer<typeof researcherProfileSchema>;
export type ReviewIssue = z.infer<typeof reviewIssueSchema>;
export type StageId = z.infer<typeof stageIdSchema>;
export type StageStatus = z.infer<typeof stageStatusSchema>;
export type CollectionStatus = z.infer<typeof collectionStatusSchema>;
export type Workspace = z.infer<typeof workspaceSchema>;
