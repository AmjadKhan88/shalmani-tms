import test from "node:test";
import assert from "node:assert/strict";
import {
  addMonths,
  dateKey,
  isValidMonthKey,
  lastMonthKeys,
  monthKeyFromDate,
  monthLabel,
  monthRangeUtc,
  toStoredDate,
} from "../../src/utils/month.js";
import { effectiveMonthlySalary, salaryNet, salaryRemaining } from "../../src/utils/salary.js";
import { derivePendingStatus, pendingAmount } from "../../src/utils/finance.js";
import { toWholePkr } from "../../src/utils/money.js";
import { buildSort, escapeRegex, paginationMeta } from "../../src/utils/query.js";
import { escapeCsv, toCsv } from "../../src/utils/csv.js";
import { durationToMs } from "../../src/utils/duration.js";

test("month keys use Asia/Karachi boundaries", () => {
  assert.equal(monthKeyFromDate(new Date("2026-11-30T20:00:00.000Z")), "2026-12");
  assert.equal(monthKeyFromDate(new Date("2026-11-30T18:59:59.000Z")), "2026-11");
  assert.equal(dateKey(new Date("2026-12-31T20:00:00.000Z")), "2027-01-01");
});

test("month arithmetic handles year boundaries", () => {
  assert.equal(addMonths("2026-12", 1), "2027-01");
  assert.equal(addMonths("2026-01", -1), "2025-12");
  assert.equal(addMonths("2026-12", -2), "2026-10");
  assert.deepEqual(lastMonthKeys(3, "2026-02"), ["2025-12", "2026-01", "2026-02"]);
  assert.equal(monthLabel("2026-12"), "December 2026");
  assert.equal(isValidMonthKey("2026-13"), false);
});

test("month UTC range is correct for Karachi", () => {
  const { start, end } = monthRangeUtc("2026-12");
  assert.equal(start.toISOString(), "2026-11-30T19:00:00.000Z");
  assert.equal(end.toISOString(), "2026-12-31T19:00:00.000Z");
});

test("date-only values are stored at noon UTC", () => {
  assert.equal(toStoredDate("2026-12-13").toISOString(), "2026-12-13T12:00:00.000Z");
  assert.equal(toStoredDate(""), null);
});

test("effective salary matches the UI calculation", () => {
  assert.equal(effectiveMonthlySalary({ salary: 50000, daysWorked: 30, deduction: 2000 }), 48000);
  assert.equal(effectiveMonthlySalary({ salary: 25000, daysWorked: 6, deduction: 0 }), 5000);
  assert.equal(effectiveMonthlySalary({ salary: 50000, daysWorked: 0, deduction: 0 }), 0);
  assert.equal(salaryNet(50000, 10000, 2000), 38000);
  assert.equal(salaryRemaining(50000, 10000, 2000, 30000), 8000);
  assert.equal(salaryNet(50000, 60000, 0), -10000);
  assert.equal(salaryRemaining(50000, 0, 0, 60000), -10000);
});

test("pending payment status is derived server-side", () => {
  assert.equal(derivePendingStatus(100000, 0), "pending");
  assert.equal(derivePendingStatus(100000, 40000), "partial");
  assert.equal(derivePendingStatus(100000, 100000), "paid");
  assert.equal(derivePendingStatus(100000, 120000), "paid");
  assert.equal(pendingAmount(100000, 40000), 60000);
});

test("money helpers round to whole PKR", () => {
  assert.equal(toWholePkr(1234.4), 1234);
  assert.equal(toWholePkr(1234.6), 1235);
  assert.equal(toWholePkr("25000"), 25000);
  assert.equal(toWholePkr(-10), 0);
});

test("query helpers whitelist sort fields", () => {
  assert.deepEqual(buildSort("-date", ["date", "amount"], "-createdAt"), { date: -1 });
  assert.deepEqual(buildSort("$where", ["date"], "-createdAt"), { createdAt: -1 });
  assert.deepEqual(buildSort("date", ["date"], "-createdAt"), { date: 1 });
  assert.equal(escapeRegex("a+b"), "a\\+b");
  assert.deepEqual(paginationMeta(42, 2, 20), { page: 2, limit: 20, total: 42, pages: 3 });
});

test("csv helpers quote special characters", () => {
  assert.equal(escapeCsv('a,"b"'), '"a,""b"""');
  assert.ok(toCsv(["A", "B"], [[1, 2]]).startsWith("\uFEFF"));
  assert.match(toCsv(["A"], [[1]]), /"A"\r\n"1"/);
});

test("JWT durations parse into cookie max ages", () => {
  assert.equal(durationToMs("15m"), 900000);
  assert.equal(durationToMs("7d"), 604800000);
  assert.equal(durationToMs("30"), 30000);
  assert.equal(durationToMs("nonsense", 1000), 1000);
});
