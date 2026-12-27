/**
 * Integer minor-unit monetary arithmetic & formatting helpers.
 * Money is NEVER stored or computed using floating-point arithmetic.
 */

export interface CurrencyDescriptor {
  code: string;
  symbol: string;
  locale: string;
  minorDigits: number;
}

export const SUPPORTED_CURRENCIES: Record<string, CurrencyDescriptor> = {
  INR: { code: "INR", symbol: "₹", locale: "en-IN", minorDigits: 2 },
  USD: { code: "USD", symbol: "$", locale: "en-US", minorDigits: 2 },
  EUR: { code: "EUR", symbol: "€", locale: "de-DE", minorDigits: 2 },
  GBP: { code: "GBP", symbol: "£", locale: "en-GB", minorDigits: 2 },
  AED: { code: "AED", symbol: "AED", locale: "en-AE", minorDigits: 2 },
  SGD: { code: "SGD", symbol: "S$", locale: "en-SG", minorDigits: 2 },
};

export function getCurrencyDescriptor(code: string): CurrencyDescriptor {
  const upper = code.toUpperCase();
  return (
    SUPPORTED_CURRENCIES[upper] ?? {
      code: upper,
      symbol: upper,
      locale: "en-US",
      minorDigits: 2,
    }
  );
}

export function assertSafeMinorUnits(value: number, label = "amount"): number {
  if (!Number.isSafeInteger(value)) {
    throw new Error(`${label} must be a safe integer in minor units.`);
  }
  return value;
}

export function addMinor(a: number, b: number): number {
  return assertSafeMinorUnits(assertSafeMinorUnits(a) + assertSafeMinorUnits(b));
}

export function subtractMinor(a: number, b: number): number {
  return assertSafeMinorUnits(assertSafeMinorUnits(a) - assertSafeMinorUnits(b));
}

export function sumMinor(values: readonly number[]): number {
  let total = 0;
  for (const val of values) {
    total = addMinor(total, val);
  }
  return total;
}

/**
 * Parses a decimal string like "450.50" or "5,000" into integer minor units
 * using pure integer string parsing (never float multiplication).
 */
export function parseMajorToMinor(
  input: string | number,
  currency = "INR"
): number {
  const { minorDigits } = getCurrencyDescriptor(currency);
  const raw = String(input).replace(/[,_\s]/g, "").trim();

  if (!/^-?\d+(\.\d+)?$/.test(raw)) {
    throw new Error(`Invalid monetary input: "${input}"`);
  }

  const isNegative = raw.startsWith("-");
  const unsigned = isNegative ? raw.slice(1) : raw;
  const [wholePart, fracPart = ""] = unsigned.split(".");

  if (fracPart.length > minorDigits) {
    throw new Error(
      `Monetary input "${input}" exceeds ${minorDigits} decimal places for ${currency}.`
    );
  }

  const multiplier = 10 ** minorDigits;
  const majorInt = Number.parseInt(wholePart, 10);
  const paddedFrac = fracPart.padEnd(minorDigits, "0");
  const minorInt = Number.parseInt(paddedFrac || "0", 10);
  const total = majorInt * multiplier + minorInt;

  const signed = isNegative ? -total : total;
  return assertSafeMinorUnits(signed);
}

/**
 * Formats integer minor units without floating-point arithmetic errors.
 */
export function formatMinorCurrency(
  minorAmount: number,
  currency = "INR",
  options?: { omitZeroDecimals?: boolean }
): string {
  const safe = assertSafeMinorUnits(minorAmount);
  const descriptor = getCurrencyDescriptor(currency);
  const multiplier = 10 ** descriptor.minorDigits;

  const isNegative = safe < 0;
  const abs = Math.abs(safe);
  const major = Math.floor(abs / multiplier);
  const remainder = abs % multiplier;

  const formattedMajor = new Intl.NumberFormat(descriptor.locale, {
    maximumFractionDigits: 0,
  }).format(major);

  const prefix = isNegative ? "-" : "";
  const symbolPrefix =
    descriptor.symbol.length > 1
      ? `${descriptor.symbol} `
      : descriptor.symbol;

  if (options?.omitZeroDecimals && remainder === 0) {
    return `${prefix}${symbolPrefix}${formattedMajor}`;
  }

  const frac = String(remainder).padStart(descriptor.minorDigits, "0");
  return `${prefix}${symbolPrefix}${formattedMajor}.${frac}`;
}

export function minorToDecimalInput(minorAmount: number, currency = "INR"): string {
  const safe = assertSafeMinorUnits(minorAmount);
  const { minorDigits } = getCurrencyDescriptor(currency);
  const multiplier = 10 ** minorDigits;
  const isNegative = safe < 0;
  const abs = Math.abs(safe);
  const major = Math.floor(abs / multiplier);
  const remainder = abs % multiplier;
  const prefix = isNegative ? "-" : "";
  if (remainder === 0) return `${prefix}${major}`;
  return `${prefix}${major}.${String(remainder).padStart(minorDigits, "0")}`;
}
