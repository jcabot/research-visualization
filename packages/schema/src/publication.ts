import { z } from "zod";

export const publicationTypeSchema = z.enum([
  "book",
  "journal",
  "conference",
  "other peer-reviewed",
  "non-peer-reviewed",
  "unknown"
]);

export const confidenceSchema = z.enum(["high", "medium", "low"]);

export const keywordSourceSchema = z.enum([
  "pdf_declared",
  "publisher_declared",
  "generated_from_title_abstract",
  "generated_from_title_only",
  "manual"
]);

export const assetStatusSchema = z.enum([
  "found",
  "downloaded",
  "uploaded",
  "missing",
  "inaccessible",
  "generated",
  "manual",
  "extracted_from_pdf"
]);

export const keywordSchema = z.object({
  label: z.string().min(1),
  source: keywordSourceSchema,
  confidence: confidenceSchema
});

export const fundingRecordSchema = z.object({
  project_name: z.string().min(1),
  grant_number: z.string().optional(),
  funder: z.string().optional(),
  funding_program: z.string().optional(),
  confidence: confidenceSchema,
  source_text: z.string().optional()
});

export const citationRecordSchema = z.object({
  title: z.string().min(1),
  authors: z.array(z.string().min(1)).default([]),
  year: z.number().int().min(1800).max(2200).nullable().default(null),
  venue: z.string().optional(),
  scholarUrl: z.string().url().optional()
});

export const publicationSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  authors: z.array(z.string().min(1)),
  year: z.number().int().min(1800).max(2200),
  venue: z.string().optional(),
  type: publicationTypeSchema,
  subtype: z.string().nullable().optional(),
  doi: z.string().nullable().optional(),
  citation_count: z.number().int().nonnegative().default(0),
  citing_publications: z.array(citationRecordSchema).default([]),
  cited_publications: z.array(citationRecordSchema).default([]),
  abstract: z.string().optional(),
  keywords: z.array(keywordSchema).default([]),
  funding: z.array(fundingRecordSchema).default([]),
  sources: z.object({
    dblp: z.string().url().optional(),
    google_scholar: z.string().url().optional(),
    google_scholar_detail: z.string().url().optional(),
    publisher: z.string().url().optional(),
    pdf: z.string().optional(),
    bibtex: z.string().optional()
  }).default({}),
  files: z.object({
    pdf: z.string().optional(),
    bibtex: z.string().optional(),
    abstract: z.string().optional()
  }).default({}),
  statuses: z.object({
    abstract: assetStatusSchema.optional(),
    pdf: assetStatusSchema.optional(),
    bibtex: assetStatusSchema.optional(),
    metadata: z.enum(["ok", "needs review", "inconsistent"]).default("ok")
  }).default({ metadata: "ok" })
});

export const researcherSchema = z.object({
  name: z.string().min(1),
  dblp_url: z.string().url().optional(),
  google_scholar_url: z.string().url().optional(),
  orcid: z.string().optional()
});

export const datasetSchema = z.object({
  schema_version: z.string().min(1),
  researcher: researcherSchema,
  publications: z.array(publicationSchema)
});

export type PublicationType = z.infer<typeof publicationTypeSchema>;
export type Confidence = z.infer<typeof confidenceSchema>;
export type KeywordSource = z.infer<typeof keywordSourceSchema>;
export type Keyword = z.infer<typeof keywordSchema>;
export type FundingRecord = z.infer<typeof fundingRecordSchema>;
export type CitationRecord = z.infer<typeof citationRecordSchema>;
export type Publication = z.infer<typeof publicationSchema>;
export type ResearcherDataset = z.infer<typeof datasetSchema>;
