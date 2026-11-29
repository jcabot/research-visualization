import { act } from "react";
import { createRoot } from "react-dom/client";
import { createEmptyWorkspace } from "@research-vis/schema";
import { expect, it, vi } from "vitest";

import { api } from "../api/client";
import { WorkspaceDataProvider } from "../workspace/WorkspaceDataContext";
import { AdminWorkspace } from "./AdminWorkspace";

vi.mock("../api/client", async (importOriginal) => ({
  ...await importOriginal<typeof import("../api/client")>(),
  api: vi.fn()
}));

it("keeps profile edits local until explicitly saved", async () => {
  const workspace = createEmptyWorkspace();
  const scholarUrl = "https://scholar.google.com/citations?user=ada";
  const updatedProfile = { ...workspace.profile, scholarUrl };
  const mockApi = vi.mocked(api)
    .mockResolvedValueOnce(workspace)
    .mockResolvedValueOnce({ profile: updatedProfile });
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

  try {
    await act(async () => {
      root.render(<WorkspaceDataProvider><AdminWorkspace /></WorkspaceDataProvider>);
    });

    const input = container.querySelector<HTMLInputElement>("input[placeholder*='scholar.google']")!;
    const fileInput = container.querySelector<HTMLInputElement>("input[type='file']")!;
    const save = container.querySelector<HTMLButtonElement>("button[type='submit']")!;
    expect(save.disabled).toBe(true);

    await act(async () => {
      const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
      setValue.call(input, scholarUrl);
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
    });
    expect(mockApi.mock.calls).toEqual([["/api/workspace"]]);
    expect(fileInput.disabled).toBe(true);
    expect(save.disabled).toBe(false);

    await act(async () => { save.click(); });
    expect(mockApi).toHaveBeenLastCalledWith("/api/workspace/profile", {
      method: "PUT",
      body: updatedProfile
    });
    expect(save.disabled).toBe(true);
    expect(fileInput.disabled).toBe(false);
    expect(container.querySelector("[role='status']")?.textContent).toContain("Saved");
  } finally {
    await act(async () => { root.unmount(); });
    container.remove();
    vi.unstubAllGlobals();
  }
});
