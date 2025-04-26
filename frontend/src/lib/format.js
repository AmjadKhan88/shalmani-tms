/* Formatting, dates and small shared helpers. */

const LOCALE = "en-PK";
const TZ = "Asia/Karachi";

export const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

export function toNumber(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

export function fmtNumber(value) {
  return toNumber(value).toLocaleString(LOCALE, { maximumFractionDigits: 0 });
}

export function money(value) {
  return "PKR " + fmtNumber(value);
}

export function compactMoney(value) {
  const n = toNumber(value);
  const abs = Math.abs(n);
  if (abs >= 10000000) {
    return "PKR " + (n / 10000000).toFixed(2).replace(/\.00$/, "") + " Cr";
  }
  if (abs >= 100000) {
    return "PKR " + (n / 100000).toFixed(2).replace(/\.00$/, "") + " Lac";
  }
  return money(n);
}

export function axisMoney(value) {
  const n = toNumber(value);
  if (Math.abs(n) >= 1000000) {
    return "Rs " + (n / 1000000).toFixed(1).replace(/\.0$/, "") + "M";
  }
  if (Math.abs(n) >= 1000) {
    return "Rs " + (n / 1000).toFixed(0) + "K";
  }
  return "Rs " + n;
}

export function sum(list, pick = (item) => item) {
  return (list || []).reduce((total, item) => total + toNumber(pick(item)), 0);
}

export function maxOf(list, pick = (item) => item) {
  return (list || []).reduce((best, item) => Math.max(best, toNumber(pick(item))), 0);
}

export function percent(part, total) {
  if (!total) return 0;
  return Math.min(100, Math.max(0, (part / total) * 100));
}

/* ------------------------------- dates ------------------------------- */

export function toDate(value) {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return new Date(value + "T12:00:00");
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function dateLong(value) {
  const date = toDate(value);
  if (!date) return "—";
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: TZ,
  }).format(date);
}

export function dateShort(value) {
  const date = toDate(value);
  if (!date) return "—";
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    timeZone: TZ,
  }).format(date);
}

export function weekdayLong(value = new Date()) {
  const date = toDate(value) || new Date();
  return new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: TZ,
  }).format(date);
}

export function dateInput(value) {
  if (!value) return "";
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}/.test(value)) {
    return value.slice(0, 10);
  }
  const date = toDate(value);
  if (!date) return "";
  return new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: TZ,
  }).format(date);
}

export function todayInput() {
  return dateInput(new Date());
}

export function monthKeyNow() {
  return todayInput().slice(0, 7);
}

export function monthKeyOf(value) {
  return dateInput(value).slice(0, 7);
}

export function monthLabel(key) {
  if (!key || !/^\d{4}-\d{2}/.test(key)) return "—";
  const [year, month] = key.split("-").map(Number);
  return `${MONTH_NAMES[month - 1] || ""} ${year}`;
}

export function monthShort(key) {
  if (!key || !/^\d{4}-\d{2}/.test(key)) return "—";
  const [year, month] = key.split("-").map(Number);
  return `${(MONTH_NAMES[month - 1] || "").slice(0, 3)} ${year}`;
}

export function currentYearMonthList() {
  const year = Number(monthKeyNow().slice(0, 4));
  return MONTH_NAMES.map((name, index) => {
    const month = String(index + 1).padStart(2, "0");
    const key = `${year}-${month}`;
    return {
      key,
      label: `${name} ${year}`,
      short: `${name.slice(0, 3)} ${year}`,
      date: `${key}-01`,
    };
  });
}

export function monthsFromKeys(keys, { ascending = true } = {}) {
  const unique = Array.from(new Set((keys || []).filter(Boolean))).sort();
  const ordered = ascending ? unique : unique.reverse();
  return ordered.map((key) => ({
    key,
    label: monthLabel(key),
    short: monthShort(key),
    date: `${key}-01`,
  }));
}

export function greeting(date = new Date()) {
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hour12: false, timeZone: TZ }).format(date)
  );
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

/* ------------------------------ people ------------------------------ */

export function initials(name) {
  return String(name || "")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("");
}

export function avatarTone(seed) {
  const text = String(seed || "person");
  let hash = 0;
  for (let i = 0; i < text.length; i += 1) {
    hash = (hash * 31 + text.charCodeAt(i)) % 9973;
  }
  return `av-${(hash % 6) + 1}`;
}

export function firstName(name) {
  return String(name || "").trim().split(/\s+/)[0] || "there";
}

/* ------------------------------ statuses ------------------------------ */

export function statusMeta(status) {
  const value = String(status || "").toLowerCase();
  if (["paid", "active", "received", "approved"].includes(value)) {
    return { label: value === "active" ? "Active" : value === "received" ? "Received" : "Paid", className: "badge-paid" };
  }
  if (["partial", "partially paid"].includes(value)) {
    return { label: "Partial", className: "badge-partial" };
  }
  if (["pending", "open"].includes(value)) {
    return { label: "Pending", className: "badge-pending" };
  }
  if (["overdue"].includes(value)) {
    return { label: "Overdue", className: "badge-overdue" };
  }
  if (["stopped", "inactive", "void", "voided", "cancelled"].includes(value)) {
    return { label: value === "inactive" ? "Inactive" : value === "void" ? "Void" : "Stopped", className: "badge-stopped" };
  }
  if (value === "sent") return { label: "Sent", className: "badge-overdue" };
  return { label: status || "—", className: "badge-method" };
}

/* ------------------------------- misc ------------------------------- */

export function errorText(error, fallback = "Something went wrong.") {
  if (!error) return fallback;
  if (Array.isArray(error.details) && error.details.length) {
    return error.details[0].message || error.message || fallback;
  }
  return error.message || fallback;
}

export function notifyDataChanged() {
  window.dispatchEvent(new Event("tms:data-changed"));
}

export function downloadCsv(filename, headers, rows) {
  const escape = (value) => {
    const text = value === null || value === undefined ? "" : String(value);
    return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  const lines = [
    headers.map(escape).join(","),
    ...rows.map((row) => row.map(escape).join(",")),
  ];
  const blob = new Blob(["\ufeff" + lines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function monthInputValue(key) {
  return /^\d{4}-\d{2}$/.test(String(key || "")) ? key : monthKeyNow();
}

export function dateForMonth(key) {
  return `${key}-01`;
}

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}
