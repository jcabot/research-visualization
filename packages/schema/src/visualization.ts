import { z } from "zod";

import { citationEdgeSchema } from "./graph";
import { publicationSchema } from "./publication";
import { workspaceSchema, type Workspace } from "./workspace";

export const publicationMapSettingsSchema = z.object({
  title: z.string().optional(),
  subtitle: z.string().optional(),
  citation_source: z.string().optional(),
  citation_as_of: z.string().optional(),
  kmeans_labels: z.record(
    z.string().regex(/^(?:[1-9]|1[0-5])$/),
    z.array(z.string().trim().min(1).max(100))
  ).refine((labels) => Object.entries(labels).every(([count, names]) => Number(count) === names.length)).optional()
});

export type PublicationMapSettings = z.infer<typeof publicationMapSettingsSchema>;

export const visualizationDataSchema = z.object({
  researcher: z.object({ name: z.string() }),
  publications: z.array(publicationSchema),
  citationEdges: z.array(citationEdgeSchema),
  mapSettings: publicationMapSettingsSchema.optional()
});

export type VisualizationData = z.infer<typeof visualizationDataSchema>;

export function toVisualizationData(workspace: Pick<Workspace, "profile" | "publications" | "citationEdges">): VisualizationData {
  return {
    researcher: { name: workspace.profile.name },
    publications: workspace.publications,
    citationEdges: workspace.citationEdges
  };
}

export const visualizationSourceSchema = visualizationDataSchema.or(workspaceSchema.pick({
  profile: true,
  publications: true,
  citationEdges: true
}).transform(toVisualizationData));
