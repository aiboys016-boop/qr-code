// Formats a numeric amount with the shop's currency symbol. Kept trivial and
// symbol-based (rather than Intl locale currency) so the shop's chosen symbol
// always renders exactly as configured, including "Rs.".
export function formatMoney(amount: number, symbol = "₹"): string {
  const n = Number.isFinite(amount) ? amount : 0;
  if (symbol === "₹" || symbol === "Rs.") {
    // DineMitra: Indian style — ₹1,250 or ₹12.50
    const whole = Math.abs(n % 1) < 0.005;
    const body = Math.abs(n).toLocaleString("en-IN", whole ? { maximumFractionDigits: 0 } : { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return `${n < 0 ? "-" : ""}₹${body}`;
  }
  return `${symbol} ${n.toFixed(2)}`;
}

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}
