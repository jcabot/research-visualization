import { afterEach, describe, expect, it, vi } from "vitest";

import { api, CSRF_COOKIE, CSRF_HEADER, readCookie } from "./client";

describe("admin API client", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    document.cookie = `${CSRF_COOKIE}=; max-age=0; path=/`;
  });

  it("reads the CSRF cookie and sends it on mutating requests", async () => {
    document.cookie = `${CSRF_COOKIE}=token-123; path=/`;
    expect(readCookie(CSRF_COOKIE)).toBe("token-123");

    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { "content-type": "application/json" }
    }));
    vi.stubGlobal("fetch", fetchMock);

    await api("/api/workspace/profile", { method: "PUT", body: { name: "Ada" } });

    expect(fetchMock).toHaveBeenCalledOnce();
    const [, options] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(options.credentials).toBe("include");
    expect(options.headers).toMatchObject({
      "Content-Type": "application/json",
      [CSRF_HEADER]: "token-123"
    });
  });
});