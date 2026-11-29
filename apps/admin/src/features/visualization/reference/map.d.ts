import type { PublicationMapSettings } from "@research-vis/schema";
import type { MapPaper } from "../mapData";

export function mountPublicationMap(
  root: ShadowRoot,
  publications: MapPaper[],
  settings: PublicationMapSettings
): () => void;
