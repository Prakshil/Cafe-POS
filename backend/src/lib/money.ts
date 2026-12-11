/**
 * Money helpers. The database stores rupees as floats for historical reasons,
 * so every calculation is rounded to paise (2 decimal places) to avoid drift
 * such as 123.00000000000001 appearing on receipts.
 */

export function roundMoney(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function toPaise(rupees: number): number {
  return Math.round((Number(rupees) + Number.EPSILON) * 100);
}

export function fromPaise(paise: number): number {
  return roundMoney(paise / 100);
}

export function sumMoney(values: number[]): number {
  return roundMoney(values.reduce((sum, value) => sum + (Number.isFinite(value) ? value : 0), 0));
}

export function percentOf(amount: number, percent: number): number {
  return roundMoney(amount * (percent / 100));
}

export function calculateTax(subtotal: number, taxPercent: number): number {
  return percentOf(subtotal, Number.isFinite(taxPercent) ? taxPercent : 0);
}
