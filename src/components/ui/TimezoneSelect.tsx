"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import { Globe, Search } from "lucide-react";
import { Input, Select } from "@/components/ui/primitives";
import { isValidIanaTimezone, resolveTimezone } from "@/lib/date";
import {
  getTimezoneOptions,
  type TimezoneOption,
} from "@/lib/timezones";

const REGION_ORDER = [
  "UTC & Global",
  "Asia",
  "America",
  "Europe",
  "Africa",
  "Australia",
  "Pacific",
  "Indian",
  "Atlantic",
  "Arctic",
  "Antarctica",
  "Other",
] as const;

const emptySubscribe = () => () => {};

function useIsHydrated(): boolean {
  return useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
}

export function TimezoneSelect({
  id = "timezone",
  name = "timezone",
  value,
  defaultValue,
  onChange,
  required = false,
}: {
  id?: string;
  name?: string;
  value?: string;
  defaultValue?: string;
  onChange?: (timezone: string) => void;
  required?: boolean;
}) {
  const isHydrated = useIsHydrated();
  const isControlled = value !== undefined;
  const [internalValue, setInternalValue] = useState(
    value ?? defaultValue ?? "Asia/Kolkata"
  );
  const selectedValue = isControlled ? value : internalValue;
  const [query, setQuery] = useState("");

  const detectedTz = useMemo(() => {
    if (!isHydrated || typeof Intl === "undefined") return null;
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return tz && isValidIanaTimezone(tz) ? resolveTimezone(tz) : null;
  }, [isHydrated]);

  const allOptions = useMemo(() => {
    const extraZones = [selectedValue, detectedTz].filter((z): z is string =>
      Boolean(z)
    );
    return getTimezoneOptions({
      referenceDate: isHydrated ? new Date() : undefined,
      extraZones,
      includeRuntimeZones: isHydrated,
    });
  }, [isHydrated, selectedValue, detectedTz]);

  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allOptions;
    const matches = allOptions.filter((opt) => opt.searchText.includes(q));
    if (
      selectedValue &&
      !matches.some((opt) => opt.value === selectedValue)
    ) {
      const current = allOptions.find((opt) => opt.value === selectedValue);
      if (current) return [current, ...matches];
    }
    return matches;
  }, [allOptions, query, selectedValue]);

  const groupedOptions = useMemo(() => {
    const map = new Map<string, TimezoneOption[]>();
    for (const opt of filteredOptions) {
      const bucket = map.get(opt.region) ?? [];
      bucket.push(opt);
      map.set(opt.region, bucket);
    }
    return Array.from(map.entries()).sort(([a], [b]) => {
      const idxA = REGION_ORDER.indexOf(a as (typeof REGION_ORDER)[number]);
      const idxB = REGION_ORDER.indexOf(b as (typeof REGION_ORDER)[number]);
      const rankA = idxA === -1 ? 999 : idxA;
      const rankB = idxB === -1 ? 999 : idxB;
      if (rankA !== rankB) return rankA - rankB;
      return a.localeCompare(b);
    });
  }, [filteredOptions]);

  function updateSelected(nextTz: string) {
    if (!isControlled) {
      setInternalValue(nextTz);
    }
    onChange?.(nextTz);
  }

  function handleDetectClick() {
    if (typeof Intl === "undefined") return;
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz && isValidIanaTimezone(tz)) {
      setQuery("");
      updateSelected(resolveTimezone(tz));
    }
  }

  const isSearching = query.trim().length > 0;

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]"
          />
          <Input
            type="search"
            aria-label="Filter timezones"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={`Filter ${allOptions.length} timezones (city, UTC+5:30, IST)...`}
            className="min-h-[44px] sm:min-h-[38px] pl-8 text-base sm:text-xs"
          />
        </div>
        <button
          type="button"
          onClick={handleDetectClick}
          title={
            detectedTz
              ? `Use browser timezone (${detectedTz})`
              : "Detect browser timezone"
          }
          className="inline-flex min-h-[44px] sm:min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl border-2 border-[var(--border-ink)] bg-[var(--surface-elevated)] px-3 text-xs font-bold text-[var(--text-primary)] shadow-[2px_2px_0_var(--shadow-ink)] hover:bg-[#FDFD96] hover:text-[#111111] cursor-pointer transition-colors"
        >
          <Globe className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Detect</span>
        </button>
      </div>

      <Select
        id={id}
        name={name}
        value={selectedValue}
        onChange={(e) => updateSelected(e.target.value)}
        required={required}
      >
        {isSearching
          ? filteredOptions.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))
          : groupedOptions.map(([region, items]) => (
              <optgroup key={region} label={`${region} (${items.length})`}>
                {items.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </optgroup>
            ))}
      </Select>
    </div>
  );
}
