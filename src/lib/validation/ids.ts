import { z } from "zod";

/**
 * Accepts both legacy RFC 4122 UUIDs (used by the local JSON harness and
 * older records) and Firebase Firestore Auto-IDs (20-char alphanumeric IDs),
 * while rejecting path separators, whitespace, empty strings, and oversized keys.
 */
export const ENTITY_ID_REGEX = /^[A-Za-z0-9][A-Za-z0-9_-]{7,127}$/;

export const entityIdSchema = z
  .string()
  .trim()
  .regex(ENTITY_ID_REGEX, "Invalid identifier format.");

export function isValidEntityId(value: string): boolean {
  return ENTITY_ID_REGEX.test(value.trim());
}
