import type { ModuleKey } from "@/lib/config";

export type CommandSearchEntityType =
  | "task"
  | "habit"
  | "goal"
  | "routine"
  | "reminder"
  | "budget"
  | "joy";

export interface CommandPaletteSearchItem {
  id: string;
  entityType: CommandSearchEntityType;
  title: string;
  /** Short non-sensitive metadata (category/status/time only — NEVER full notes or secrets). */
  subtitle?: string;
  href: string;
  moduleKey?: ModuleKey;
  badge: string;
}

/**
 * Pure TypeScript zero-dependency fuzzy scorer.
 * Returns null if query does not match; higher score = stronger match.
 */
export function fuzzyScore(query: string, candidate: string): number | null {
  const q = query.trim().toLowerCase();
  if (!q) return 0;
  const text = candidate.toLowerCase();

  if (text === q) return 1000;
  if (text.startsWith(q)) return 850 - (text.length - q.length) * 0.1;

  const words = text.split(/[\s\-_/·]+/);
  if (words.some((w) => w.startsWith(q))) {
    return 700 - text.indexOf(q) * 0.2;
  }

  const substrIdx = text.indexOf(q);
  if (substrIdx !== -1) {
    return 520 - substrIdx * 0.5;
  }

  // Ordered subsequence match
  let qi = 0;
  let score = 100;
  let lastMatch = -1;
  for (let ti = 0; ti < text.length && qi < q.length; ti++) {
    if (text[ti] === q[qi]) {
      if (lastMatch === ti - 1) score += 18;
      if (ti === 0 || /[\s\-_/·]/.test(text[ti - 1] ?? "")) score += 12;
      lastMatch = ti;
      qi++;
    }
  }
  if (qi < q.length) return null;
  return score - (text.length - q.length) * 0.25;
}

export function searchCommandItems(
  items: readonly CommandPaletteSearchItem[],
  query: string,
  limit = 20
): CommandPaletteSearchItem[] {
  const trimmed = query.trim();
  if (!trimmed) {
    return items.slice(0, limit);
  }

  const scored: Array<{ item: CommandPaletteSearchItem; score: number }> = [];
  for (const item of items) {
    const titleScore = fuzzyScore(trimmed, item.title);
    const subScore = item.subtitle ? fuzzyScore(trimmed, item.subtitle) : null;
    const typeScore = fuzzyScore(trimmed, item.badge);
    const best = Math.max(
      titleScore ?? -1,
      subScore !== null ? subScore * 0.72 : -1,
      typeScore !== null ? typeScore * 0.5 : -1
    );
    if (best > 0) {
      scored.push({ item, score: best });
    }
  }

  scored.sort((a, b) =>
    b.score !== a.score
      ? b.score - a.score
      : a.item.title.localeCompare(b.item.title)
  );
  return scored.slice(0, limit).map((entry) => entry.item);
}
