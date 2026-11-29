import { afterEach, describe, expect, it, vi } from "vitest";

import { api } from "./client";

describe("admin API client", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("adds the local edit header to mutating requests", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { "content-type": "application/json" }
    }));
    vi.stubGlobal("fetch", fetchMock);

    await api("/api/workspace/profile", { method: "PUT", body: { name: "Ada" } });

    expect(fetchMock).toHaveBeenCalledOnce();
    const [, options] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(options.headers).toMatchObject({
      "Content-Type": "application/json",
      "X-Research-Atlas": "1"
    });
  });
});