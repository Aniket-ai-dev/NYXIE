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

const ZERO_DECIMAL_CURRENCIES = new Set([
  "BIF",
  "CLP",
  "DJF",
  "GNF",
  "ISK",
  "JPY",
  "KMF",
  "KRW",
  "MGA",
  "PYG",
  "RWF",
  "UGX",
  "VND",
  "VUV",
  "XAF",
  "XOF",
  "XPF",
]);

const THREE_DECIMAL_CURRENCIES = new Set([
  "BHD",
  "IQD",
  "JOD",
  "KWD",
  "LYD",
  "OMR",
  "TND",
]);

export const SUPPORTED_CURRENCIES: Record<string, CurrencyDescriptor> = {
  INR: { code: "INR", symbol: "₹", locale: "en-IN", minorDigits: 2 },
  USD: { code: "USD", symbol: "$", locale: "en-US", minorDigits: 2 },
  EUR: { code: "EUR", symbol: "€", locale: "de-DE", minorDigits: 2 },
  GBP: { code: "GBP", symbol: "£", locale: "en-GB", minorDigits: 2 },
  AED: { code: "AED", symbol: "AED", locale: "en-AE", minorDigits: 2 },
  SGD: { code: "SGD", symbol: "S$", locale: "en-SG", minorDigits: 2 },
  JPY: { code: "JPY", symbol: "¥", locale: "ja-JP", minorDigits: 0 },
  KRW: { code: "KRW", symbol: "₩", locale: "ko-KR", minorDigits: 0 },
  VND: { code: "VND", symbol: "₫", locale: "vi-VN", minorDigits: 0 },
  KWD: { code: "KWD", symbol: "KD", locale: "en-KW", minorDigits: 3 },
  BHD: { code: "BHD", symbol: "BD", locale: "en-BH", minorDigits: 3 },
  OMR: { code: "OMR", symbol: "OMR", locale: "en-OM", minorDigits: 3 },
};

export function getCurrencyMinorDigits(code: string): number {
  const upper = code.trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(upper)) {
    throw new Error(`Invalid ISO 4217 currency code: "${code}"`);
  }
  const known = SUPPORTED_CURRENCIES[upper];
  if (known) return known.minorDigits;
  if (ZERO_DECIMAL_CURRENCIES.has(upper)) return 0;
  if (THREE_DECIMAL_CURRENCIES.has(upper)) return 3;
  if (
    typeof Intl !== "undefined" &&
    typeof Intl.supportedValuesOf === "function"
  ) {
    const supported = new Set(Intl.supportedValuesOf("currency"));
    if (!supported.has(upper)) {
      throw new Error(`Unsupported currency code: "${code}"`);
    }
  }
  try {
    const digits = new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: upper,
    }).resolvedOptions().maximumFractionDigits;
    if (typeof digits === "number" && digits >= 0 && digits <= 3) {
      return digits;
    }
  } catch {
    throw new Error(`Unsupported currency code: "${code}"`);
  }
  throw new Error(`Unsupported currency minor digits for "${code}"`);
}

export function isSupportedCurrencyCode(code: string): boolean {
  try {
    getCurrencyMinorDigits(code);
    return true;
  } catch {
    return false;
  }
}

export function getCurrencyDescriptor(code: string): CurrencyDescriptor {
  const upper = code.trim().toUpperCase();
  const known = SUPPORTED_CURRENCIES[upper];
  if (known) return known;
  const minorDigits = getCurrencyMinorDigits(upper);
  return {
    code: upper,
    symbol: upper,
    locale: "en-US",
    minorDigits,
  };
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
 * Supports 0-, 2-, and 3-decimal ISO 4217 currencies (FIX-012).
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
  const paddedFrac = minorDigits > 0 ? fracPart.padEnd(minorDigits, "0") : "0";
  const minorInt = minorDigits > 0 ? Number.parseInt(paddedFrac, 10) : 0;
  if (!Number.isSafeInteger(majorInt)) {
    throw new Error("Monetary input exceeds safe integer range.");
  }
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

  if (
    descriptor.minorDigits === 0 ||
    (options?.omitZeroDecimals && remainder === 0)
  ) {
    return `${prefix}${symbolPrefix}${formattedMajor}`;
  }

  const frac = String(remainder).padStart(descriptor.minorDigits, "0");
  return `${prefix}${symbolPrefix}${formattedMajor}.${frac}`;
}

export function minorToDecimalInput(minorAmount: number, currency = "INR"): string {
  const safe = assertSafeMinorUnits(minorAmount);
  const { minorDigits } = getCurrencyDescriptor(currency);
  if (minorDigits === 0) return String(safe);
  const multiplier = 10 ** minorDigits;
  const isNegative = safe < 0;
  const abs = Math.abs(safe);
  const major = Math.floor(abs / multiplier);
  const remainder = abs % multiplier;
  const prefix = isNegative ? "-" : "";
  if (remainder === 0) return `${prefix}${major}`;
  return `${prefix}${major}.${String(remainder).padStart(minorDigits, "0")}`;
}
