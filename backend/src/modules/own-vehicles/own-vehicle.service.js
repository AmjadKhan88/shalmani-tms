import { OwnVehicleSaving } from "./own-vehicle-saving.model.js";
import { AppError } from "../../utils/AppError.js";
import { recordAudit } from "../../utils/audit.js";
import { monthKeyNow } from "../../utils/month.js";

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

function round(value) {
  return Math.max(0, Math.round(Number(value) || 0));
}

function currentYear() {
  return Number(monthKeyNow().slice(0, 4));
}

function resolveYear(value) {
  return Number(value) || currentYear();
}

function normalizeVehicleNo(value) {
  return String(value || "").trim().toUpperCase();
}

function normalizeMonths(months = []) {
  const map = new Map();
  for (const entry of months) {
    const month = Number(entry.month);
    const amount = round(entry.amount);
    if (month >= 1 && month <= 12) map.set(month, amount);
  }
  return map;
}

function positiveMonths(map) {
  return Array.from(map.entries())
    .filter(([, amount]) => amount > 0)
    .sort((a, b) => a[0] - b[0]);
}

function detailMonths(records) {
  const byMonth = new Map(records.map((record) => [record.month, record]));
  return MONTH_NAMES.map((name, index) => {
    const record = byMonth.get(index + 1);
    return {
      month: index + 1,
      name,
      amount: record ? round(record.amount) : 0,
      recordId: record ? String(record._id) : null,
    };
  });
}

async function getYears() {
  const years = await OwnVehicleSaving.distinct("year");
  const set = new Set(years.map((year) => Number(year)).filter(Boolean));
  set.add(currentYear());
  return Array.from(set).sort((a, b) => b - a);
}

export async function getSummary(requestedYear) {
  const year = resolveYear(requestedYear);

  const [totalRow, vehicleRows, monthCount, years, vehicleNumbers] = await Promise.all([
    OwnVehicleSaving.aggregate([
      { $match: { year } },
      { $group: { _id: null, totalSaving: { $sum: "$amount" } } },
    ]),
    OwnVehicleSaving.aggregate([
      { $match: { year } },
      { $group: { _id: "$vehicleNo", totalSaving: { $sum: "$amount" } } },
    ]),
    OwnVehicleSaving.countDocuments({ year }),
    getYears(),
    OwnVehicleSaving.distinct("vehicleNo"),
  ]);

  const totalSaving = round(totalRow[0]?.totalSaving);
  const totalVehicles = vehicleRows.length;

  return {
    year,
    totalVehicles,
    totalSaving,
    monthCount,
    averageSaving: totalVehicles ? Math.round(totalSaving / totalVehicles) : 0,
    years,
    vehicleNumbers: vehicleNumbers
      .map((value) => normalizeVehicleNo(value))
      .filter(Boolean)
      .sort(),
  };
}

export async function listYearlySavings(requestedYear) {
  const year = resolveYear(requestedYear);
  const rows = await OwnVehicleSaving.aggregate([
    { $match: { year } },
    {
      $group: {
        _id: "$vehicleNo",
        totalSaving: { $sum: "$amount" },
        monthsRecorded: { $sum: 1 },
        lastUpdated: { $max: "$updatedAt" },
      },
    },
    { $sort: { _id: 1 } },
  ]);

  return rows.map((row) => ({
    vehicleNo: row._id,
    year,
    totalSaving: round(row.totalSaving),
    monthsRecorded: row.monthsRecorded,
    lastUpdated: row.lastUpdated,
  }));
}

export async function getVehicleYearDetail(requestedVehicleNo, requestedYear) {
  const vehicleNo = normalizeVehicleNo(requestedVehicleNo);
  const year = resolveYear(requestedYear);
  if (!vehicleNo) throw new AppError("Vehicle number is required.", 400);

  const records = await OwnVehicleSaving.find({ vehicleNo, year }).sort({ month: 1 });
  if (!records.length) {
    throw new AppError("No saving record found for this vehicle and year.", 404);
  }

  const months = detailMonths(records);
  return {
    vehicleNo,
    year,
    totalSaving: months.reduce((sum, item) => sum + item.amount, 0),
    monthsRecorded: records.length,
    months,
  };
}

export async function createVehicleYear(payload, req) {
  const vehicleNo = normalizeVehicleNo(payload.vehicleNo);
  const year = resolveYear(payload.year);
  const months = positiveMonths(normalizeMonths(payload.months));

  if (!months.length) {
    throw new AppError("Enter a saving amount for at least one month.", 400);
  }

  const exists = await OwnVehicleSaving.exists({ vehicleNo, year });
  if (exists) {
    throw new AppError(
      `${vehicleNo} already has a saving record for ${year}. Use Edit to update it.`,
      409
    );
  }

  const created = await OwnVehicleSaving.insertMany(
    months.map(([month, amount]) => ({
      vehicleNo,
      year,
      month,
      amount,
      createdBy: req.user._id,
      updatedBy: req.user._id,
    })),
    { ordered: true }
  );

  await recordAudit({
    req,
    action: "create",
    entityType: "OwnVehicleSaving",
    entityId: created[0]?._id || null,
    after: {
      vehicleNo,
      year,
      months: months.map(([month, amount]) => ({ month, amount })),
      totalSaving: months.reduce((sum, [, amount]) => sum + amount, 0),
    },
    meta: { vehicleNo, year },
  });

  return getVehicleYearDetail(vehicleNo, year);
}

export async function updateVehicleYear(requestedVehicleNo, requestedYear, payload, req) {
  const vehicleNo = normalizeVehicleNo(requestedVehicleNo);
  const year = resolveYear(requestedYear);
  const existing = await OwnVehicleSaving.find({ vehicleNo, year });
  if (!existing.length) {
    throw new AppError("No saving record found for this vehicle and year.", 404);
  }

  const target = normalizeMonths(payload.months);
  const months = positiveMonths(target);
  if (!months.length) {
    throw new AppError(
      "Keep at least one monthly saving amount. Use Delete if you want to remove this record.",
      400
    );
  }

  const before = {
    vehicleNo,
    year,
    totalSaving: existing.reduce((sum, record) => sum + round(record.amount), 0),
    months: existing
      .slice()
      .sort((a, b) => a.month - b.month)
      .map((record) => ({ month: record.month, amount: round(record.amount) })),
  };

  await Promise.all(
    months.map(([month, amount]) =>
      OwnVehicleSaving.findOneAndUpdate(
        { vehicleNo, year, month },
        {
          $set: { amount, updatedBy: req.user._id },
          $setOnInsert: { createdBy: req.user._id },
        },
        { upsert: true, returnDocument: "after", runValidators: true, setDefaultsOnInsert: true }
      )
    )
  );

  const keep = new Set(months.map(([month]) => month));
  const removeIds = existing.filter((record) => !keep.has(record.month)).map((record) => record._id);
  if (removeIds.length) {
    await OwnVehicleSaving.deleteMany({ _id: { $in: removeIds } });
  }

  const after = {
    vehicleNo,
    year,
    totalSaving: months.reduce((sum, [, amount]) => sum + amount, 0),
    months: months.map(([month, amount]) => ({ month, amount })),
  };

  await recordAudit({
    req,
    action: "update",
    entityType: "OwnVehicleSaving",
    entityId: existing[0]._id,
    before,
    after,
    meta: { vehicleNo, year },
  });

  return getVehicleYearDetail(vehicleNo, year);
}

export async function deleteVehicleYear(requestedVehicleNo, requestedYear, req) {
  const vehicleNo = normalizeVehicleNo(requestedVehicleNo);
  const year = resolveYear(requestedYear);
  const existing = await OwnVehicleSaving.find({ vehicleNo, year });
  if (!existing.length) {
    throw new AppError("No saving record found for this vehicle and year.", 404);
  }

  const before = {
    vehicleNo,
    year,
    totalSaving: existing.reduce((sum, record) => sum + round(record.amount), 0),
    months: existing
      .slice()
      .sort((a, b) => a.month - b.month)
      .map((record) => ({ month: record.month, amount: round(record.amount) })),
  };

  await OwnVehicleSaving.deleteMany({ vehicleNo, year });

  await recordAudit({
    req,
    action: "delete",
    entityType: "OwnVehicleSaving",
    entityId: existing[0]._id,
    before,
    after: null,
    meta: { vehicleNo, year },
  });

  return true;
}

export const ownVehicleService = {
  getSummary,
  listYearlySavings,
  getVehicleYearDetail,
  createVehicleYear,
  updateVehicleYear,
  deleteVehicleYear,
};
