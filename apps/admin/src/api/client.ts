export class ApiError extends Error {
  readonly status: number;
  readonly details?: unknown;

  constructor(status: number, message: string, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.details = details;
  }
}

type ApiOptions = {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  signal?: AbortSignal;
};

export async function api<T>(path: string, options: ApiOptions = {}): Promise<T> {
  const method = options.method ?? "GET";
  const headers: Record<string, string> = {};
  let body: BodyInit | undefined;

  if (options.body instanceof FormData) {
    body = options.body;
  } else if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(options.body);
  }

  if (method !== "GET") {
    headers["X-Research-Atlas"] = "1";
  }

  const response = await fetch(path, {
    method,
    headers,
    body,
    signal: options.signal
  });

  if (response.status === 204) {
    return undefined as T;
  }

  const contentType = response.headers.get("content-type") ?? "";
  if (!response.ok) {
    let payload: { error?: string; details?: unknown } = {};
    if (contentType.includes("application/json")) {
      payload = await response.json() as { error?: string; details?: unknown };
    }
    throw new ApiError(response.status, payload.error ?? `Request failed: ${response.status}`, payload.details);
  }

  if (contentType.includes("application/json")) {
    return await response.json() as T;
  }
  return await response.blob() as T;
}
