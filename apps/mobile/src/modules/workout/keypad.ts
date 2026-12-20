/** Pure keypad logic: applies a key press to a number string with the right decimal separator. */
export type KeypadDigit = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9';
export type KeypadKey = KeypadDigit | ',' | '.' | 'backspace' | '+' | '-';

export interface KeypadOptions {
  /** Increment/decrement step for `+` and `-` keys (e.g. 2.5 for weight, 1 for reps). */
  step: number;
  /** Whether decimal input (`,` or `.`) is allowed. */
  allowDecimal: boolean;
  /** Preferred decimal separator for step results when `value` has none yet. Defaults to `,`. */
  decimalSeparator?: ',' | '.';
}

function parseNumeric(raw: string): number {
  const normalized = raw.trim().replace(',', '.');
  if (!normalized || normalized === '.') return 0;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
}

function detectSeparator(value: string, fallback: ',' | '.'): ',' | '.' {
  if (value.includes('.')) return '.';
  if (value.includes(',')) return ',';
  return fallback;
}

function formatNumber(n: number, separator: ',' | '.'): string {
  // Round to 4 decimals to eliminate binary floating-point noise (e.g. 0.1 + 0.2).
  const rounded = Math.round(n * 10000) / 10000 || 0;
  return String(rounded).replace('.', separator);
}

/**
 * Pure key reducer for the custom numeric keypad (#76):
 * - digits avoid leading zeros (`'0' + '5' -> '5'`, `'0' + '0' -> '0'`)
 * - at most one decimal separator, ignored when `allowDecimal` is false (`'' + ',' -> '0,'`)
 * - backspace removes the last character
 * - `+` / `-` steps by `step`, clamped at `>= 0`
 */
export function applyKey(value: string, key: KeypadKey, options: KeypadOptions): string {
  const { step, allowDecimal, decimalSeparator = ',' } = options;

  if (key === 'backspace') {
    return value.length > 0 ? value.slice(0, -1) : '';
  }

  if (key === ',' || key === '.') {
    if (!allowDecimal) return value;
    if (value.includes(',') || value.includes('.')) return value;
    return value.length === 0 ? `0${key}` : `${value}${key}`;
  }

  if (key === '+' || key === '-') {
    if (!Number.isFinite(step) || step <= 0) return value;
    const current = parseNumeric(value);
    const rawNext = key === '+' ? current + step : Math.max(0, current - step);
    const next = allowDecimal ? rawNext : Math.round(rawNext);
    const sep = detectSeparator(value, decimalSeparator);
    return formatNumber(next, sep);
  }

  // Digit 0-9: prevent redundant leading zeros like "00" or "05".
  if (value === '0') {
    return key === '0' ? '0' : key;
  }
  return `${value}${key}`;
}
