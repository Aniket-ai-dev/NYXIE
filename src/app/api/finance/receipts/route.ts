import crypto from "node:crypto";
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
import {
  AppHttpError,
  sanitizeFilename,
  toSafeErrorResponse,
} from "@/lib/security/sanitize";

const ALLOWED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
]);
const MAX_RECEIPT_BYTES = 5 * 1024 * 1024;

export async function POST(request: NextRequest) {
  try {
    const { user } = await requireApiContext(request, {
      rateLimitKey: "finance:receipt",
      limit: 20,
    });

    const formData = await request.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      throw new AppHttpError("Receipt file is required.", 400);
    }

    if (!ALLOWED_MIME_TYPES.has(file.type)) {
      throw new AppHttpError(
        "Only JPEG, PNG, WebP, or PDF receipts are allowed.",
        415
      );
    }

    if (file.size > MAX_RECEIPT_BYTES) {
      throw new AppHttpError("Receipt file must be 5 MB or smaller.", 413);
    }

    const safeName = sanitizeFilename(file.name);
    const storagePath = `receipts/${user.id}/${crypto.randomUUID()}-${safeName}`;
    const buffer = Buffer.from(await file.arrayBuffer());

    if (isFirebaseConfigured()) {
      const { firebaseStorageBucket } = getServerEnv();
      const storage = getAdminStorage();
      if (!firebaseStorageBucket || !storage) {
        throw new AppHttpError(
          "Firebase Storage bucket is not configured (requires Blaze plan + FIREBASE_STORAGE_BUCKET).",
          503
        );
      }
      const bucket = storage.bucket(firebaseStorageBucket);
      const fileRef = bucket.file(storagePath);
      await fileRef.save(buffer, {
        contentType: file.type,
        resumable: false,
        metadata: {
          metadata: {
            userId: user.id,
          },
        },
      });
      return NextResponse.json({ receipt_path: storagePath }, { status: 201 });
    }

    if (!isLocalHarnessAllowed()) {
      throw new AppHttpError("Storage unavailable", 503);
    }

    const baseDir =
      process.env.VERCEL === "1"
        ? os.tmpdir()
        : path.join(process.cwd(), ".tmp");
    const diskTarget = path.join(baseDir, storagePath);
    fs.mkdirSync(path.dirname(diskTarget), { recursive: true });
    fs.writeFileSync(diskTarget, buffer);

    return NextResponse.json({ receipt_path: storagePath }, { status: 201 });
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}
