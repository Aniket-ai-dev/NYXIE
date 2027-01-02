import { NextResponse } from "next/server";
import { ZodError } from "zod";

export class AppHttpError extends Error {
  status: number;
  code: string;
  retryAfterSeconds?: number;
  details?: Record<string, unknown>;

  constructor(
    message: string,
    status = 400,
    code = "BAD_REQUEST",
    retryAfterSeconds?: number,
    details?: Record<string, unknown>
  ) {
    super(message);
    this.status = status;
    this.code = code;
    this.retryAfterSeconds = retryAfterSeconds;
    this.details = details;
  }
}

export function sanitizePlainText(input: string, maxLength = 2000): string {
  return input
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .trim()
    .slice(0, maxLength);
}

/**
 * Strips path separators, traversal sequences (`..`), leading dots, and unsafe
 * characters so user filenames can never escape directories or hide extensions.
 */
export function sanitizeFilename(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "";
  const cleaned = base
    .replace(/\.\.+/g, "_")
    .replace(/[^a-zA-Z0-9._-]/g, "_")
    .replace(/^[._-]+/, "")
    .replace(/_+/g, "_")
    .slice(0, 100);
  return cleaned || "file";
}

export function sanitizeLogValue(value: unknown, maxLength = 120): string {
  return String(value ?? "")
    .replace(/[\r\n\t\u0000-\u001F\u007F]+/g, " ")
    .trim()
    .slice(0, maxLength);
}

export function toSafeErrorResponse(error: unknown) {
  if (error instanceof AppHttpError) {
    const headers: Record<string, string> = {};
    if (error.retryAfterSeconds && error.retryAfterSeconds > 0) {
      headers["Retry-After"] = String(Math.ceil(error.retryAfterSeconds));
    }
    return NextResponse.json(
      { error: error.message, code: error.code, ...(error.details ?? {}) },
      { status: error.status, headers }
    );
  }

  if (error instanceof ZodError) {
    return NextResponse.json(
      {
        error: "Validation failed.",
        code: "VALIDATION_ERROR",
        issues: error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      },
      { status: 422 }
    );
  }

  if (error instanceof SyntaxError) {
    return NextResponse.json(
      {
        error: "Invalid JSON payload.",
        code: "INVALID_JSON",
      },
      { status: 400 }
    );
  }

  // Never serialize internal errors, stack traces, or environment secrets.
  return NextResponse.json(
    {
      error: "An unexpected server error occurred.",
      code: "INTERNAL_ERROR",
    },
    { status: 500 }
  );
}
