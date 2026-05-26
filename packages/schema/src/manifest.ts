import { z } from "zod";

export const packageManifestSchema = z.object({
  schema_version: z.string().min(1),
  created_at: z.string().min(1),
  created_by: z.string().min(1),
  researcher: z.object({
    name: z.string().min(1),
    dblp_url: z.string().url().optional(),
    google_scholar_url: z.string().url().optional()
  }),
  files: z.object({
    workbook: z.string().min(1),
    dataset: z.string().min(1),
    graph: z.string().min(1),
    bibtex: z.string().min(1)
  }),
  counts: z.object({
    publications: z.number().int().nonnegative(),
    citation_edges: z.number().int().nonnegative(),
    pdfs: z.number().int().nonnegative(),
    review_issues_open: z.number().int().nonnegative()
  })
});

export type PackageManifest = z.infer<typeof packageManifestSchema>;
