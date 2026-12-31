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

const MAX_RECEIPT_BYTES = 5 * 1024 * 1024;

interface DetectedReceiptType {
  mime: "image/jpeg" | "image/png" | "image/webp" | "application/pdf";
  ext: ".jpg" | ".png" | ".webp" | ".pdf";
}

function detectReceiptMagicBytes(buf: Buffer): DetectedReceiptType | null {
  if (buf.length < 12) return null;

  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { mime: "image/jpeg", ext: ".jpg" };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return { mime: "image/png", ext: ".png" };
  }

  // WebP: RIFF....WEBP
  if (
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return { mime: "image/webp", ext: ".webp" };
  }

  // PDF: %PDF-
  if (buf.subarray(0, 5).toString("ascii") === "%PDF-") {
    return { mime: "application/pdf", ext: ".pdf" };
  }

  return null;
}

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

    if (file.size === 0) {
      throw new AppHttpError("Receipt file is empty.", 400);
    }

    if (file.size > MAX_RECEIPT_BYTES) {
      throw new AppHttpError("Receipt file must be 5 MB or smaller.", 413);
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const detected = detectReceiptMagicBytes(buffer);
    if (!detected) {
      throw new AppHttpError(
        "Unsupported receipt content. Only valid JPEG, PNG, WebP, or PDF files are accepted.",
        415,
        "UNSUPPORTED_MEDIA_TYPE"
      );
    }

    // Derive canonical filename strictly from sanitized stem + server-detected extension.
    const rawSafe = sanitizeFilename(file.name);
    const stem = rawSafe.replace(/\.[^.]+$/, "").replace(/^\.+/, "") || "receipt";
    const safeName = `${stem.slice(0, 80)}${detected.ext}`;
    const storagePath = `receipts/${user.id}/${crypto.randomUUID()}-${safeName}`;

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
        contentType: detected.mime,
        resumable: false,
        metadata: {
          contentDisposition: "attachment",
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
        ? path.resolve(os.tmpdir())
        : path.resolve(process.cwd(), ".tmp");
    const diskTarget = path.resolve(baseDir, storagePath);
    if (!diskTarget.startsWith(`${path.resolve(baseDir, "receipts", user.id)}${path.sep}`)) {
      throw new AppHttpError("Invalid receipt path.", 400, "INVALID_PATH");
    }
    fs.mkdirSync(path.dirname(diskTarget), { recursive: true });
    fs.writeFileSync(diskTarget, buffer);

    return NextResponse.json({ receipt_path: storagePath }, { status: 201 });
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}
