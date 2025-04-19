import { SparePart } from "./spare-part.model.js";
import { AppError } from "../../utils/AppError.js";
import { recordAudit } from "../../utils/audit.js";
import { buildSort, paginationMeta, searchRegex, skipFor } from "../../utils/query.js";
import { monthKeyNow, monthRangeUtc, toStoredDate, todayStoredDate } from "../../utils/month.js";

const SORT_FIELDS = ["date", "item", "vehicle", "total", "status", "createdAt"];

function round(value) {
  return Math.max(0, Math.round(Number(value) || 0));
}

export function sparePartDto(part) {
  return {
    id: String(part._id || part.id),
    date: part.date,
    item: part.item,
    description: part.description || "",
    qty: round(part.qty),
    unitPrice: round(part.unitPrice),
    total: round(part.total),
    buyer: part.buyer || "",
    vehicle: part.vehicle,
    status: part.status,
    invoiceUrl: part.invoiceUrl || "",
    invoicePublicId: part.invoicePublicId || "",
    createdAt: part.createdAt,
    updatedAt: part.updatedAt,
  };
}

async function findPart(id) {
  const part = await SparePart.findById(id);
  if (!part) throw new AppError("Spare part record not found.", 404);
  return part;
}

export async function listSpareParts(query = {}) {
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.max(1, Number(query.limit) || 20);
  const filter = {};

  if (query.status) filter.status = query.status;
  if (query.vehicle) filter.vehicle = new RegExp(`^${searchRegex(query.vehicle).source}$`, "i");
  if (query.search) {
    const expression = searchRegex(query.search);
    filter.$or = [
      { item: expression },
      { description: expression },
      { buyer: expression },
      { vehicle: expression },
    ];
  }
  if (query.startDate || query.endDate) {
    filter.date = {};
    if (query.startDate) filter.date.$gte = query.startDate;
    if (query.endDate) filter.date.$lte = query.endDate;
  }

  const sort = buildSort(query.sort, SORT_FIELDS, "-date");
  const [items, total] = await Promise.all([
    SparePart.find(filter).sort(sort).skip(skipFor(page, limit)).limit(limit),
    SparePart.countDocuments(filter),
  ]);

  return {
    items: items.map(sparePartDto),
    meta: paginationMeta(total, page, limit),
  };
}

export async function createSparePart(payload, req) {
  const part = await SparePart.create({
    date: payload.date ? toStoredDate(payload.date) : todayStoredDate(),
    item: payload.item,
    description: payload.description || "",
    qty: payload.qty,
    unitPrice: payload.unitPrice,
    total: payload.qty * payload.unitPrice,
    buyer: payload.buyer || "",
    vehicle: payload.vehicle,
    status: payload.status || "Pending",
    invoiceUrl: payload.invoiceUrl || "",
    invoicePublicId: payload.invoicePublicId || "",
    createdBy: req.user._id,
  });

  await recordAudit({
    req,
    action: "create",
    entityType: "SparePart",
    entityId: part._id,
    after: sparePartDto(part),
  });

  return part;
}

export async function updateSparePart(id, payload, req) {
  const part = await findPart(id);
  const before = sparePartDto(part);

  for (const field of [
    "item",
    "description",
    "qty",
    "unitPrice",
    "buyer",
    "vehicle",
    "status",
    "invoiceUrl",
    "invoicePublicId",
  ]) {
    if (payload[field] !== undefined) part[field] = payload[field];
  }
  if (payload.date !== undefined) {
    part.date = payload.date ? toStoredDate(payload.date) : part.date;
  }

  part.total = Math.max(0, round(part.qty) * round(part.unitPrice));
  await part.save();

  await recordAudit({
    req,
    action: "update",
    entityType: "SparePart",
    entityId: part._id,
    before,
    after: sparePartDto(part),
  });

  return part;
}

export async function deleteSparePart(id, req) {
  const part = await findPart(id);
  const before = sparePartDto(part);
  await part.deleteOne();

  await recordAudit({
    req,
    action: "delete",
    entityType: "SparePart",
    entityId: part._id,
    before,
    after: null,
  });

  return true;
}

export async function getSpareSummary(requestedMonth) {
  const monthKey = requestedMonth || monthKeyNow();
  const { start, end } = monthRangeUtc(monthKey);

  const [overall, statusRows, monthRow] = await Promise.all([
    SparePart.aggregate([
      {
        $group: {
          _id: null,
          count: { $sum: 1 },
          total: { $sum: "$total" },
        },
      },
    ]),
    SparePart.aggregate([
      {
        $group: {
          _id: "$status",
          count: { $sum: 1 },
          total: { $sum: "$total" },
        },
      },
    ]),
    SparePart.aggregate([
      { $match: { date: { $gte: start, $lt: end } } },
      { $group: { _id: null, count: { $sum: 1 }, total: { $sum: "$total" } } },
    ]),
  ]);

  const totals = overall[0] || { count: 0, total: 0 };
  const month = monthRow[0] || { count: 0, total: 0 };
  const statusCounts = { Paid: 0, Pending: 0 };
  const statusTotals = { Paid: 0, Pending: 0 };
  for (const row of statusRows) {
    if (row._id in statusCounts) {
      statusCounts[row._id] = row.count;
      statusTotals[row._id] = round(row.total);
    }
  }

  return {
    monthKey,
    count: totals.count,
    total: round(totals.total),
    pendingCount: statusCounts.Pending,
    pendingAmount: statusTotals.Pending,
    paidCount: statusCounts.Paid,
    paidAmount: statusTotals.Paid,
    thisMonthCount: month.count,
    thisMonth: round(month.total),
    statusCounts,
    statusTotals,
  };
}

export const sparePartService = {
  listSpareParts,
  createSparePart,
  updateSparePart,
  deleteSparePart,
  getSpareSummary,
  sparePartDto,
};
