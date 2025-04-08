export function escapeCsv(value) {
  const text = String(value === undefined || value === null ? "" : value);
  return `"${text.replace(/"/g, '""')}"`;
}

export function toCsv(headers, rows) {
  return (
    "\uFEFF" +
    [headers, ...(rows || [])]
      .map((row) => row.map(escapeCsv).join(","))
      .join("\r\n")
  );
}
