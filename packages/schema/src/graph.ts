import { z } from "zod";

export const citationEdgeSchema = z.object({
  id: z.string().min(1),
  source_publication_id: z.string().min(1),
  target_publication_id: z.string().min(1),
  matched_reference_text: z.string().optional(),
  match_confidence: z.enum(["high", "medium", "low", "manual"]),
  match_method: z.enum(["doi", "title", "fuzzy_title", "author_year", "manual"])
});

export const citationGraphSchema = z.object({
  schema_version: z.string().min(1),
  edges: z.array(citationEdgeSchema)
});

export type CitationEdge = z.infer<typeof citationEdgeSchema>;
export type CitationGraph = z.infer<typeof citationGraphSchema>;
