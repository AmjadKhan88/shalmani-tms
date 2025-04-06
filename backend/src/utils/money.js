/**
 * Money is stored as whole PKR integers. Nothing here accepts paisa.
 */
export function toWholePkr(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return 0;
  return Math.max(0, Math.round(number));
}

export function isWholePkr(value) {
  return typeof value === "number" && Number.isFinite(value) && Number.isInteger(value);
}

export function remainingAmount(net, paid) {
  return Math.max(0, toWholePkr(net) - toWholePkr(paid));
}

export function sumMoney(values) {
  return (values || []).reduce((total, value) => total + toWholePkr(value), 0);
}
