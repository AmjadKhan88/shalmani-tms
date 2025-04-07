export const TIME_ZONE = "Asia/Karachi";
export const MONTH_KEY_REGEX = /^\d{4}-(0[1-9]|1[0-2])$/;
const MONTH_NAMES = [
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

const dateKeyFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** YYYY-MM-DD in Asia/Karachi. */
export function dateKey(date = new Date()) {
  return dateKeyFormatter.format(date instanceof Date ? date : new Date(date));
}

/** YYYY-MM in Asia/Karachi. */
export function monthKeyFromDate(date = new Date()) {
  return dateKey(date).slice(0, 7);
}

export function monthKeyNow() {
  return monthKeyFromDate(new Date());
}

export function isValidMonthKey(value) {
  if (typeof value !== "string" || !MONTH_KEY_REGEX.test(value)) return false;
  const month = Number(value.slice(5, 7));
  return month >= 1 && month <= 12;
}

export function parseMonthKey(value) {
  if (!isValidMonthKey(value)) return null;
  return {
    year: Number(value.slice(0, 4)),
    month: Number(value.slice(5, 7)),
    key: value,
  };
}

export function addMonths(value, delta) {
  const parsed = parseMonthKey(value);
  if (!parsed) throw new Error(`Invalid month key: ${value}`);
  const zeroBased = parsed.year * 12 + (parsed.month - 1) + Number(delta || 0);
  const year = Math.floor(zeroBased / 12);
  const month = (zeroBased % 12 + 12) % 12 + 1;
  return `${year}-${String(month).padStart(2, "0")}`;
}

/** First moment of the month in Asia/Karachi, as a UTC Date. */
export function monthStartUtc(value) {
  if (!isValidMonthKey(value)) throw new Error(`Invalid month key: ${value}`);
  return new Date(`${value}-01T00:00:00+05:00`);
}

/** Exclusive first moment of the next month, as a UTC Date. */
export function monthEndUtc(value) {
  return monthStartUtc(addMonths(value, 1));
}

export function monthRangeUtc(value) {
  return { start: monthStartUtc(value), end: monthEndUtc(value) };
}

export function monthLabel(value) {
  const parsed = parseMonthKey(value);
  if (!parsed) return value;
  return `${MONTH_NAMES[parsed.month - 1]} ${parsed.year}`;
}

export function lastMonthKeys(count, from = monthKeyNow()) {
  const total = Math.max(1, Number(count) || 1);
  return Array.from({ length: total }, (_, index) => addMonths(from, index - (total - 1)));
}

/**
 * Stores a date-only field at 12:00 UTC so it displays on the same calendar day
 * in Pakistan and most other time zones.
 */
export function toStoredDate(value) {
  if (value === undefined || value === null || value === "") return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  const text = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    return new Date(`${text}T12:00:00.000Z`);
  }
  const parsed = new Date(text);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function todayStoredDate() {
  return toStoredDate(dateKey(new Date()));
}

export function monthFirstStoredDate(monthKey) {
  if (!isValidMonthKey(monthKey)) return null;
  return toStoredDate(`${monthKey}-01`);
}

export function storedDateKey(value) {
  if (!value) return "";
  return new Date(value).toISOString().slice(0, 10);
}
