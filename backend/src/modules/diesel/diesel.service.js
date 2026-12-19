import { DieselPurchase } from "./diesel-purchase.model.js";
import { AppError } from "../../utils/AppError.js";
import { recordAudit } from "../../utils/audit.js";
import { buildSort, escapeRegex, paginationMeta, skipFor } from "../../utils/query.js";
import { dateKey, toStoredDate, todayStoredDate } from "../../utils/month.js";

const SORT_FIELDS = ["date", "vehicleNo", "pumpName", "quantity", "totalAmount", "paidAmount", "status", "createdAt"];

function round(value) {
  return Math.max(0, Math.round(Number(value) || 0));
}

function formatPkr(value) {
  return `PKR ${round(value).toLocaleString("en-PK")}`;
}

export function dieselPurchaseDto(purchase) {
  const totalAmount = round(purchase.totalAmount);
  const paidAmount = round(purchase.paidAmount);
  const payments = (purchase.payments || [])
    .slice()
    .sort(
      (a, b) =>
        new Date(b.date).getTime() - new Date(a.date).getTime() ||
        String(b.createdAt || "").localeCompare(String(a.createdAt || ""))
    )
    .map((payment) => ({
      id: String(payment._id || payment.id),
      date: payment.date,
      amount: round(payment.amount),
      method: payment.method || "Cash",
      note: payment.note || "",
      createdAt: payment.createdAt,
    }));

  return {
    id: String(purchase._id || purchase.id),
    date: purchase.date,
    vehicleNo: purchase.vehicleNo,
    pumpName: purchase.pumpName,
    quantity: round(purchase.quantity),
    ratePerLitre: round(purchase.ratePerLitre),
    totalAmount,
    paidAmount,
    remainingBalance: Math.max(0, totalAmount - paidAmount),
    status: purchase.status,
    comments: purchase.comments || "",
    payments,
    paymentCount: payments.length,
    lastPaymentDate: payments[0]?.date || null,
    createdAt: purchase.createdAt,
    updatedAt: purchase.updatedAt,
  };
}

function startOfDay(value) {
  const key = dateKey(value);
  return key ? new Date(`${key}T00:00:00.000Z`) : null;
}

function startOfNextDay(value) {
  const start = startOfDay(value);
  return start ? new Date(start.getTime() + 24 * 60 * 60 * 1000) : null;
}

function buildFilter(query = {}) {
  const filter = {};

  if (query.status) filter.status = query.status;
  if (query.vehicleNo) {
    filter.vehicleNo = new RegExp(`^${escapeRegex(query.vehicleNo)}$`, "i");
  }
  if (query.pumpName) {
    filter.pumpName = new RegExp(`^${escapeRegex(query.pumpName)}$`, "i");
  }
  if (query.search) {
    const expression = new RegExp(escapeRegex(query.search), "i");
    filter.$or = [
      { vehicleNo: expression },
      { pumpName: expression },
      { comments: expression },
    ];
  }

  if (query.startDate || query.endDate) {
    filter.date = {};
    if (query.startDate) filter.date.$gte = startOfDay(query.startDate);
    if (query.endDate) filter.date.$lt = startOfNextDay(query.endDate);
  }

  return filter;
}

async function findPurchase(id) {
  const purchase = await DieselPurchase.findById(id);
  if (!purchase) throw new AppError("Diesel purchase not found.", 404);
  return purchase;
}

export async function listDieselPurchases(query = {}) {
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.max(1, Number(query.limit) || 20);
  const filter = buildFilter(query);
  const sort = buildSort(query.sort, SORT_FIELDS, "-date");

  const [items, total] = await Promise.all([
    DieselPurchase.find(filter)
      .sort({ ...sort, createdAt: -1 })
      .skip(skipFor(page, limit))
      .limit(limit),
    DieselPurchase.countDocuments(filter),
  ]);

  return {
    items: items.map(dieselPurchaseDto),
    meta: paginationMeta(total, page, limit),
  };
}

export async function getDieselSummary(query = {}) {
  const filter = buildFilter(query);

  const [totals, statusRows, pumps, vehicles] = await Promise.all([
    DieselPurchase.aggregate([
      { $match: filter },
      {
        $group: {
          _id: null,
          count: { $sum: 1 },
          litres: { $sum: "$quantity" },
          totalAmount: { $sum: "$totalAmount" },
          paidAmount: { $sum: "$paidAmount" },
        },
      },
    ]),
    DieselPurchase.aggregate([
      { $match: filter },
      { $group: { _id: "$status", count: { $sum: 1 } } },
    ]),
    DieselPurchase.distinct("pumpName"),
    DieselPurchase.distinct("vehicleNo"),
  ]);

  const row = totals[0] || { count: 0, litres: 0, totalAmount: 0, paidAmount: 0 };
  const statusCounts = { Pending: 0, "Partially Paid": 0, Paid: 0 };
  for (const status of statusRows) {
    if (status._id in statusCounts) statusCounts[status._id] = status.count;
  }

  const totalAmount = round(row.totalAmount);
  const paidAmount = round(row.paidAmount);

  return {
    count: row.count,
    totalLitres: round(row.litres),
    totalAmount,
    paidAmount,
    outstanding: Math.max(0, totalAmount - paidAmount),
    pendingCount: statusCounts.Pending,
    partialCount: statusCounts["Partially Paid"],
    paidCount: statusCounts.Paid,
    statusCounts,
    pumps: pumps.filter(Boolean).sort((a, b) => a.localeCompare(b)),
    vehicles: vehicles.filter(Boolean).sort((a, b) => a.localeCompare(b)),
  };
}

export async function getDieselPurchase(id) {
  const purchase = await findPurchase(id);
  return dieselPurchaseDto(purchase);
}

export async function createDieselPurchase(payload, req) {
  const quantity = round(payload.quantity);
  const rate = round(payload.ratePerLitre);
  const total = quantity * rate;
  const paidNow = round(payload.paidNow);

  if (paidNow > total) {
    throw new AppError(
      `Amount paid now cannot be more than the total amount of ${formatPkr(total)}.`,
      422
    );
  }

  const purchaseDate = payload.date ? toStoredDate(payload.date) : todayStoredDate();
  const payments =
    paidNow > 0
      ? [
          {
            date: purchaseDate,
            amount: paidNow,
            method: payload.paymentMethod || "Cash",
            note: "Payment at purchase",
            createdBy: req.user._id,
          },
        ]
      : [];

  const purchase = await DieselPurchase.create({
    date: purchaseDate,
    vehicleNo: payload.vehicleNo,
    pumpName: payload.pumpName,
    quantity,
    ratePerLitre: rate,
    comments: payload.comments || "",
    payments,
    createdBy: req.user._id,
    updatedBy: req.user._id,
  });

  await recordAudit({
    req,
    action: "create",
    entityType: "DieselPurchase",
    entityId: purchase._id,
    after: dieselPurchaseDto(purchase),
  });

  return purchase;
}

export async function updateDieselPurchase(id, payload, req) {
  const purchase = await findPurchase(id);
  const before = dieselPurchaseDto(purchase);

  const quantity =
    payload.quantity !== undefined ? round(payload.quantity) : round(purchase.quantity);
  const rate =
    payload.ratePerLitre !== undefined ? round(payload.ratePerLitre) : round(purchase.ratePerLitre);
  const nextTotal = quantity * rate;
  const paidAmount = round(purchase.paidAmount);

  if (nextTotal < paidAmount) {
    throw new AppError(
      `Total amount cannot be less than ${formatPkr(paidAmount)} already paid.`,
      422
    );
  }

  for (const field of ["vehicleNo", "pumpName", "comments"]) {
    if (payload[field] !== undefined) purchase[field] = payload[field];
  }
  if (payload.quantity !== undefined) purchase.quantity = quantity;
  if (payload.ratePerLitre !== undefined) purchase.ratePerLitre = rate;
  if (payload.date !== undefined) {
    purchase.date = payload.date ? toStoredDate(payload.date) : purchase.date;
  }

  purchase.updatedBy = req.user._id;
  await purchase.save();

  await recordAudit({
    req,
    action: "update",
    entityType: "DieselPurchase",
    entityId: purchase._id,
    before,
    after: dieselPurchaseDto(purchase),
  });

  return purchase;
}

export async function addDieselPayment(id, payload, req) {
  const purchase = await findPurchase(id);
  const before = dieselPurchaseDto(purchase);
  const totalAmount = round(purchase.totalAmount);
  const paidAmount = round(purchase.paidAmount);
  const remaining = Math.max(0, totalAmount - paidAmount);
  const amount = round(payload.amount);

  if (remaining <= 0) {
    throw new AppError("This diesel purchase is already fully paid.", 409);
  }
  if (amount > remaining) {
    throw new AppError(
      `Payment cannot exceed the remaining balance of ${formatPkr(remaining)}.`,
      422
    );
  }

  purchase.payments.push({
    date: payload.date ? toStoredDate(payload.date) : todayStoredDate(),
    amount,
    method: payload.method || "Cash",
    note: payload.note || "",
    createdBy: req.user._id,
  });
  purchase.updatedBy = req.user._id;
  await purchase.save();

  await recordAudit({
    req,
    action: "payment",
    entityType: "DieselPurchase",
    entityId: purchase._id,
    before,
    after: dieselPurchaseDto(purchase),
    meta: { amount, method: payload.method || "Cash" },
  });

  return purchase;
}

export async function removeDieselPayment(id, paymentId, req) {
  const purchase = await findPurchase(id);
  const payment = purchase.payments.id(paymentId);
  if (!payment) throw new AppError("Diesel payment not found.", 404);

  const before = dieselPurchaseDto(purchase);
  const removed = {
    id: String(payment._id),
    date: payment.date,
    amount: round(payment.amount),
    method: payment.method,
    note: payment.note || "",
  };

  purchase.payments.pull(paymentId);
  purchase.updatedBy = req.user._id;
  await purchase.save();

  await recordAudit({
    req,
    action: "payment-delete",
    entityType: "DieselPurchase",
    entityId: purchase._id,
    before,
    after: dieselPurchaseDto(purchase),
    meta: { removed },
  });

  return purchase;
}

export async function deleteDieselPurchase(id, req) {
  const purchase = await findPurchase(id);
  const before = dieselPurchaseDto(purchase);
  await purchase.deleteOne();

  await recordAudit({
    req,
    action: "delete",
    entityType: "DieselPurchase",
    entityId: purchase._id,
    before,
    after: null,
  });

  return true;
}

export const dieselService = {
  listDieselPurchases,
  getDieselSummary,
  getDieselPurchase,
  createDieselPurchase,
  updateDieselPurchase,
  addDieselPayment,
  removeDieselPayment,
  deleteDieselPurchase,
  dieselPurchaseDto,
};
