export interface EditConflictPayload {
  error: string;
  code: "EDIT_CONFLICT";
  serverVersion: Record<string, unknown>;
  clientPatch: Record<string, unknown>;
  changedFields: string[];
}

export function computeChangedFields(
  serverVersion: Record<string, unknown>,
  clientPatch: Record<string, unknown>
): string[] {
  const skip = new Set(["expected_updated_at", "updated_at", "created_at", "id", "user_id"]);
  const changed: string[] = [];
  for (const [key, value] of Object.entries(clientPatch)) {
    if (skip.has(key) || value === undefined) continue;
    const serverVal = serverVersion[key];
    if (JSON.stringify(serverVal) !== JSON.stringify(value)) {
      changed.push(key);
    }
  }
  return changed.sort();
}
