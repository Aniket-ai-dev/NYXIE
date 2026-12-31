import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import {
  getServerEnv,
  isFirebaseConfigured,
  isLocalHarnessAllowed,
} from "@/lib/env";
import { getAdminStorage } from "@/lib/firebase/admin";
import { requireApiContext } from "@/lib/security/api-guard";
import { AppHttpError, toSafeErrorResponse } from "@/lib/security/sanitize";

const MIME_BY_EXT: Readonly<Record<string, string>> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".pdf": "application/pdf",
};

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  try {
    const { user } = await requireApiContext(request, {
      rateLimitKey: "finance:receipt:download",
      limit: 60,
    });
    const segments = (await context.params).path ?? [];
    if (
      segments.length < 2 ||
      segments.some((s) => !s || s === "." || s === ".." || s.includes("\\"))
    ) {
      throw new AppHttpError("Receipt not found.", 404, "NOT_FOUND");
    }

    const storagePath = `receipts/${segments.join("/")}`;
    const expectedPrefix = `receipts/${user.id}/`;
    if (!storagePath.startsWith(expectedPrefix)) {
      throw new AppHttpError("Receipt not found.", 404, "NOT_FOUND");
    }

    const ext = path.extname(storagePath).toLowerCase();
    const contentType = MIME_BY_EXT[ext];
    if (!contentType) {
      throw new AppHttpError("Receipt not found.", 404, "NOT_FOUND");
    }

    const filename = path.basename(storagePath).replace(/["\r\n]/g, "_");

    if (isFirebaseConfigured()) {
      const { firebaseStorageBucket } = getServerEnv();
      const storage = getAdminStorage();
      if (!firebaseStorageBucket || !storage) {
        throw new AppHttpError("Storage unavailable.", 503);
      }
      const fileRef = storage.bucket(firebaseStorageBucket).file(storagePath);
      const [exists] = await fileRef.exists();
      if (!exists) {
        throw new AppHttpError("Receipt not found.", 404, "NOT_FOUND");
      }
      const [bytes] = await fileRef.download();
      return new NextResponse(new Uint8Array(bytes), {
        status: 200,
        headers: {
          "Content-Type": contentType,
          "Content-Disposition": `attachment; filename="${filename}"`,
          "X-Content-Type-Options": "nosniff",
          "Cache-Control": "private, no-store, max-age=0",
        },
      });
    }

    if (!isLocalHarnessAllowed()) {
      throw new AppHttpError("Storage unavailable.", 503);
    }

    const baseDir =
      process.env.VERCEL === "1"
        ? path.resolve(os.tmpdir())
        : path.resolve(process.cwd(), ".tmp");
    const userRoot = path.resolve(baseDir, "receipts", user.id);
    const resolved = path.resolve(baseDir, storagePath);
    if (!resolved.startsWith(`${userRoot}${path.sep}`) || !fs.existsSync(resolved)) {
      throw new AppHttpError("Receipt not found.", 404, "NOT_FOUND");
    }
    const bytes = fs.readFileSync(resolved);
    return new NextResponse(new Uint8Array(bytes), {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Content-Disposition": `attachment; filename="${filename}"`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store, max-age=0",
      },
    });
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}
