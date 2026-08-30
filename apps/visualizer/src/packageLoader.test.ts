import { describe, expect, it } from "vitest";

import { samplePackageUrl } from "./packageLoader";

describe("samplePackageUrl", () => {
  it("prefixes the Vite base URL", () => {
    expect(samplePackageUrl("manifest.json")).toBe("/sample-package/manifest.json");
  });
});
