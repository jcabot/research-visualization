import type { PublicationMapSettings } from "@research-vis/schema";
import type { MapPaper } from "../mapData";

export type MapAppearance = { theme: "light" | "dark"; palette: string };

export function mountPublicationMap(
  root: ShadowRoot,
  publications: MapPaper[],
  settings: PublicationMapSettings & {
    appearance?: MapAppearance;
    researcherLinks?: { label: string; href: string }[];
    missingPdfIds?: ReadonlySet<number>;
    requestPdfs?: (index: number) => Promise<(string | undefined)[]>;
  },
  onAppearanceChange?: (appearance: MapAppearance) => void
): () => void;
