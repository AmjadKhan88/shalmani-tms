const UNIT_MS = {
  ms: 1,
  s: 1000,
  m: 60 * 1000,
  h: 60 * 60 * 1000,
  d: 24 * 60 * 60 * 1000,
  w: 7 * 24 * 60 * 60 * 1000,
};

/**
 * Parses a jsonwebtoken-style duration ("15m", "7d") into milliseconds.
 * A bare number is treated as seconds, matching jsonwebtoken.
 */
export function durationToMs(value, fallbackMs = 15 * 60 * 1000) {
  if (value === undefined || value === null || value === "") return fallbackMs;
  if (typeof value === "number" && Number.isFinite(value)) return value * 1000;

  const match = String(value).trim().match(/^(\d+(?:\.\d+)?)\s*(ms|s|m|h|d|w)?$/i);
  if (!match) return fallbackMs;
  const amount = Number(match[1]);
  const unit = (match[2] || "s").toLowerCase();
  return Math.round(amount * (UNIT_MS[unit] || 1000));
}
