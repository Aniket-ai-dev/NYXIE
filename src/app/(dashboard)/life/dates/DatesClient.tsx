"use client";

import { useMemo, useState } from "react";
import {
  INDIAN_STATE_OPTIONS,
  findLongWeekends,
  getIndianHolidaysForYear,
  type IndianStateCode,
} from "@/lib/holidays/india";
import { EditorialCard, Label, Select } from "@/components/ui/primitives";

export function DatesClient({ defaultYear }: { defaultYear: number }) {
  const [year, setYear] = useState(
    defaultYear >= 2026 && defaultYear <= 2030 ? defaultYear : 2027
  );
  const [stateCode, setStateCode] = useState<IndianStateCode>("ALL");

  const holidays = useMemo(
    () => getIndianHolidaysForYear(year, stateCode),
    [year, stateCode]
  );
  const longWeekends = useMemo(() => findLongWeekends(holidays), [holidays]);

  return (
    <div className="space-y-5">
      <EditorialCard className="grid gap-4 sm:grid-cols-2">
        <div>
          <Label htmlFor="hol-year">Year (Offline 2026–2030)</Label>
          <Select
            id="hol-year"
            value={String(year)}
            onChange={(e) => setYear(Number(e.target.value))}
          >
            {[2026, 2027, 2028, 2029, 2030].map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <Label htmlFor="hol-state">Region / State Observances</Label>
          <Select
            id="hol-state"
            value={stateCode}
            onChange={(e) => setStateCode(e.target.value as IndianStateCode)}
          >
            {INDIAN_STATE_OPTIONS.map((opt) => (
              <option key={opt.code} value={opt.code}>
                {opt.label}
              </option>
            ))}
          </Select>
        </div>
      </EditorialCard>

      <div className="grid gap-4 md:grid-cols-2">
        <EditorialCard className="space-y-3">
          <h2 className="text-lg font-extrabold">
            Indian Holidays ({year})
          </h2>
          <ul className="divide-y divide-[var(--border-subtle)] text-sm">
            {holidays.map((h) => (
              <li
                key={`${h.date}-${h.name}`}
                className="flex items-center justify-between gap-2 py-2"
              >
                <div>
                  <p className="font-bold">{h.name}</p>
                  <p className="text-xs text-[var(--text-muted)] uppercase">
                    {h.scope === "national" ? "National" : `State (${h.scope})`} · {h.kind}
                  </p>
                </div>
                <span className="shrink-0 font-extrabold tabular-nums text-xs">
                  {h.date}
                </span>
              </li>
            ))}
          </ul>
        </EditorialCard>

        <EditorialCard className="space-y-3">
          <h2 className="text-lg font-extrabold">Long-Weekend Suggestions</h2>
          {longWeekends.length > 0 ? (
            <ul className="space-y-2.5 text-sm">
              {longWeekends.map((lw) => (
                <li
                  key={`${lw.holidayDate}-${lw.holidayName}`}
                  className="rounded-xl border border-[var(--border-ink)] bg-[#FDFD96] p-3 text-[#111111]"
                >
                  <p className="font-extrabold">
                    {lw.holidayName} · {lw.holidayDate} ({lw.weekday})
                  </p>
                  <p className="text-xs mt-0.5">{lw.tip}</p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-[var(--text-muted)]">
              No natural or 1-leave long weekends detected for this selection.
            </p>
          )}
        </EditorialCard>
      </div>
    </div>
  );
}
