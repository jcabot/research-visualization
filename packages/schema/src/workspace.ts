import { z } from "zod";

import { citationEdgeSchema } from "./graph";
import { publicationSchema } from "./publication";

export const researcherProfileSchema = z.object({
  name: z.string(),
  scholarUrl: z.string(),
  orcid: z.string(),
  homepage: z.string()
}).strip();

export const collectionStatusSchema = z.enum(["idle", "collecting", "done", "error"]);

export const workspaceSchema = z.object({
  profile: researcherProfileSchema,
  publications: z.array(publicationSchema),
  citationEdges: z.array(citationEdgeSchema),
  collectionLog: z.array(z.string()),
  collectionStatus: collectionStatusSchema,
  error: z.string().nullable(),
  lastImports: z.object({
    scholar: z.string().optional()
  }).strip()
});

export type ResearcherProfile = z.infer<typeof researcherProfileSchema>;
export type Workspace = z.infer<typeof workspaceSchema>;

export function createEmptyWorkspace(): Workspace {
  return {
    profile: { name: "", scholarUrl: "", orcid: "", homepage: "" },
    publications: [],
    citationEdges: [],
    collectionLog: [],
    collectionStatus: "idle",
    error: null,
    lastImports: {}
  };
}
