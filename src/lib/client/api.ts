export interface ApiMutateResult<T = Record<string, unknown>> {
  ok: boolean;
  status: number;
  data?: T;
  error?: string;
}

/**
 * Shared typed client mutation helper (FIX-016).
 * Always checks `response.ok`, safely parses structured `{ error }` messages,
 * and never silently treats HTTP errors as success.
 */
export async function apiMutate<T = Record<string, unknown>>(
  url: string,
  options: Omit<RequestInit, "body"> & { body?: unknown } = {}
): Promise<ApiMutateResult<T>> {
  const { body, headers, ...rest } = options;
  const finalHeaders = new Headers(headers);
  if (body !== undefined && !finalHeaders.has("Content-Type")) {
    finalHeaders.set("Content-Type", "application/json");
  }

  try {
    const res = await fetch(url, {
      ...rest,
      headers: finalHeaders,
      body:
        body === undefined
          ? undefined
          : typeof body === "string"
            ? body
            : JSON.stringify(body),
    });

    const json = (await res.json().catch(() => ({}))) as { error?: string } & T;
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        data: json,
        error:
          typeof json?.error === "string" && json.error.trim()
            ? json.error
            : `Request failed (HTTP ${res.status}).`,
      };
    }

    return { ok: true, status: res.status, data: json };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      error:
        err instanceof Error && err.message
          ? err.message
          : "Network error — please check your connection and try again.",
    };
  }
}
