// @vitest-environment node
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();

function collectFiles(dir: string): string[] {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const results: string[] = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFiles(full));
    } else if (entry.isFile()) {
      results.push(full);
    }
  }
  return results;
}

describe("Cloud Firestore security rules, indexes, and zero-Supabase migration audit", () => {
  it("enforces strict user ownership, append-only audit logs, and default deny in firestore.rules", () => {
    const rules = fs.readFileSync(path.join(ROOT, "firestore.rules"), "utf8");
    expect(rules).toContain("rules_version = '2';");
    expect(rules).toContain("service cloud.firestore");
    expect(rules).toContain("function isSignedIn()");
    expect(rules).toContain("return request.auth != null;");
    expect(rules).toContain("function isOwner(userId)");
    expect(rules).toContain("return isSignedIn() && request.auth.uid == userId;");
    expect(rules).toContain("match /users/{userId}/audit_logs/{logId}");
    expect(rules).toContain("allow read, create: if isOwner(userId);");
    expect(rules).toContain("allow update, delete: if false;");
    expect(rules).toContain("match /users/{userId}/{document=**}");
    expect(rules).toContain("allow read, write: if isOwner(userId);");
    expect(rules).toContain("match /notification_jobs/{jobId}");
    expect(rules).toContain("resource.data.user_id == request.auth.uid");
    expect(rules).toContain("request.resource.data.user_id == request.auth.uid");
    expect(rules).toContain("match /{document=**}");
    expect(rules).toContain("allow read, write: if false;");
  });

  it("enforces user path isolation, MIME checks, 5 MB limit, and default deny in storage.rules", () => {
    const rules = fs.readFileSync(path.join(ROOT, "storage.rules"), "utf8");
    expect(rules).toContain("rules_version = '2';");
    expect(rules).toContain("service firebase.storage");
    expect(rules).toContain("match /receipts/{userId}/{allPaths=**}");
    expect(rules).toContain("request.auth != null && request.auth.uid == userId");
    expect(rules).toContain("5 * 1024 * 1024");
    expect(rules).toContain("image/(jpeg|png|webp)|application/pdf");
    expect(rules).toContain("match /{allPaths=**}");
    expect(rules).toContain("allow read, write: if false;");
  });

  it("declares valid composite indexes in firestore.indexes.json", () => {
    const raw = fs.readFileSync(
      path.join(ROOT, "firestore.indexes.json"),
      "utf8"
    );
    const parsed = JSON.parse(raw) as {
      indexes: Array<{
        collectionGroup: string;
        fields: Array<{ fieldPath: string; order: string }>;
      }>;
    };

    expect(Array.isArray(parsed.indexes)).toBe(true);
    expect(parsed.indexes.length).toBeGreaterThanOrEqual(4);

    const groups = parsed.indexes.map((i) => i.collectionGroup);
    expect(groups).toContain("notification_jobs");
    expect(groups).toContain("transactions");
    expect(groups).toContain("notification_history");
  });

  it("removes all legacy Supabase dependencies, folders, and src references", () => {
    const pkgRaw = fs.readFileSync(path.join(ROOT, "package.json"), "utf8");
    const pkg = JSON.parse(pkgRaw) as {
      dependencies: Record<string, string>;
      devDependencies?: Record<string, string>;
    };

    expect(pkg.dependencies.firebase).toBeDefined();
    expect(pkg.dependencies["firebase-admin"]).toBeDefined();
    expect(pkg.dependencies["@supabase/supabase-js"]).toBeUndefined();
    expect(pkg.dependencies["@supabase/ssr"]).toBeUndefined();

    expect(fs.existsSync(path.join(ROOT, "supabase"))).toBe(false);
    expect(fs.existsSync(path.join(ROOT, "src/lib/supabase"))).toBe(false);

    const srcFiles = collectFiles(path.join(ROOT, "src"));
    for (const filePath of srcFiles) {
      const content = fs.readFileSync(filePath, "utf8");
      expect(content.toLowerCase()).not.toContain("supabase");
    }
  });

  it("keeps integer minor-unit finance helpers and idempotent Firestore transactions intact", () => {
    const moneySrc = fs.readFileSync(
      path.join(ROOT, "src/lib/money.ts"),
      "utf8"
    );
    expect(moneySrc).toContain("Number.isSafeInteger");
    expect(moneySrc).toContain("assertSafeMinorUnits");

    const financeSrc = fs.readFileSync(
      path.join(ROOT, "src/modules/finance/service.ts"),
      "utf8"
    );
    expect(financeSrc).toContain("runIdempotentCreate");
    expect(financeSrc).toContain("runTransaction");

    const rationSrc = fs.readFileSync(
      path.join(ROOT, "src/modules/ration/service.ts"),
      "utf8"
    );
    expect(rationSrc).toContain("runIdempotentCreate");
    expect(rationSrc).toContain("runTransaction");
    expect(rationSrc).toContain("confirmShoppingListPurchase");
  });
});
