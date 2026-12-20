import { expect, it } from "vitest";

import { runAnalyzerProcess } from "../src/publicationMapImport";

// Simulate a PDF library emitting more warnings than execFile's default buffer.
const warnings = 'process.stderr.write("font warning\\n".repeat(200000));';

it("allows the analyzer to finish despite megabytes of PDF warnings", async () => {
  await expect(runAnalyzerProcess(process.execPath, ["-e", warnings], new AbortController().signal))
    .resolves.toBeUndefined();
});

it("reports the final input diagnostic after noisy PDF warnings", async () => {
  const script = warnings + 'console.error("publication-map: Invalid PDF header"); process.exitCode = 2;';
  await expect(runAnalyzerProcess(process.execPath, ["-e", script], new AbortController().signal))
    .rejects.toMatchObject({ status: 400, message: "Invalid PDF header" });
});

it("stops a running analyzer when the request is cancelled", async () => {
  const controller = new AbortController();
  const pending = runAnalyzerProcess(process.execPath, ["-e", "setInterval(() => {}, 1000)"], controller.signal);
  controller.abort();
  await expect(pending).rejects.toMatchObject({ name: "AbortError" });
});
