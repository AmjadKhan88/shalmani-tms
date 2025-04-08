export function escapeRegex(value) {
  return String(value || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function searchRegex(value) {
  return new RegExp(escapeRegex(value), "i");
}

/**
 * Whitelists a sort string such as "-date" so clients cannot inject fields.
 */
export function buildSort(sort, allowedFields, fallback = "-createdAt") {
  const text = String(sort || "").trim();
  const match = text.match(/^(-?)([A-Za-z0-9_.]+)$/);
  if (!match) return sortObject(fallback);
  const field = match[2];
  if (!allowedFields.includes(field)) return sortObject(fallback);
  return { [field]: match[1] === "-" ? -1 : 1 };
}

export function sortObject(sort) {
  const text = String(sort || "-createdAt").trim();
  const descending = text.startsWith("-");
  const field = text.replace(/^-/, "") || "createdAt";
  return { [field]: descending ? -1 : 1 };
}

export function paginationMeta(total, page, limit) {
  const safeTotal = Math.max(0, Number(total) || 0);
  const safeLimit = Math.max(1, Number(limit) || 20);
  return {
    page: Math.max(1, Number(page) || 1),
    limit: safeLimit,
    total: safeTotal,
    pages: Math.max(1, Math.ceil(safeTotal / safeLimit)),
  };
}

export function skipFor(page, limit) {
  return (Math.max(1, Number(page) || 1) - 1) * Math.max(1, Number(limit) || 20);
}

export function dateRangeFilter(field, startDate, endDate) {
  const filter = {};
  if (startDate) filter.$gte = startDate;
  if (endDate) filter.$lte = endDate;
  return Object.keys(filter).length ? { [field]: filter } : {};
}
