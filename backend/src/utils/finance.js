export function derivePendingStatus(totalAmount, receivedTotal) {
  const total = Math.max(0, Math.round(Number(totalAmount) || 0));
  const received = Math.max(0, Math.round(Number(receivedTotal) || 0));
  if (received <= 0) return "pending";
  if (received >= total) return "paid";
  return "partial";
}

export function pendingAmount(totalAmount, receivedTotal) {
  return Math.max(
    0,
    Math.round(Number(totalAmount) || 0) - Math.round(Number(receivedTotal) || 0)
  );
}
