import { PendingPayment } from "./pending-payment.model.js";
import { PendingPaymentReceipt } from "./pending-payment-receipt.model.js";
import { AppError } from "../../utils/AppError.js";
import { recordAudit } from "../../utils/audit.js";
import { buildSort, paginationMeta, searchRegex, skipFor } from "../../utils/query.js";
import { derivePendingStatus, pendingAmount } from "../../utils/finance.js";
import { toStoredDate, todayStoredDate } from "../../utils/month.js";

const SORT_FIELDS = ["dueDate", "totalAmount", "receivedTotal", "customerName", "createdAt"];
const DAY_MS = 24 * 60 * 60 * 1000;

function round(value) {
  return Math.max(0, Math.round(Number(value) || 0));
}

function pendingStatusCondition(receivedExpression, totalExpression) {
  return {
    $cond: [
      { $lte: [receivedExpression, 0] },
      "pending",
      { $cond: [{ $gte: [receivedExpression, totalExpression] }, "paid", "partial"] },
    ],
  };
}

export function pendingPaymentDto(payment) {
  if (!payment) return null;
  const totalAmount = round(payment.totalAmount);
  const receivedTotal = round(payment.receivedTotal);
  const pending = pendingAmount(totalAmount, receivedTotal);
  const status = derivePendingStatus(totalAmount, receivedTotal);
  const due = payment.dueDate ? new Date(payment.dueDate) : null;
  const overdueDays =
    due && status !== "paid" ? Math.max(0, Math.floor((Date.now() - due.getTime()) / DAY_MS)) : 0;

  return {
    id: String(payment._id || payment.id),
    vehicleNumber: payment.vehicleNumber,
    pageNo: payment.pageNo ?? null,
    customerName: payment.customerName,
    contact: payment.contact || "",
    totalAmount,
    receivedTotal,
    pending,
    status,
    dueDate: payment.dueDate || null,
    overdueDays,
    overdue: status !== "paid" && overdueDays > 30,
    note: payment.note || "",
    voidedAt: payment.voidedAt || null,
    createdAt: payment.createdAt,
    updatedAt: payment.updatedAt,
  };
}

export function pendingReceiptDto(receipt) {
  return {
    id: String(receipt._id),
    pendingPaymentId: String(receipt.pendingPaymentId),
    amount: round(receipt.amount),
    date: receipt.date,
    method: receipt.method || "Bank",
    reference: receipt.reference || "",
    note: receipt.note || "",
    voidedAt: receipt.voidedAt || null,
    createdAt: receipt.createdAt,
  };
}

async function findPending(id) {
  const payment = await PendingPayment.findOne({ _id: id, voidedAt: null });
  if (!payment) throw new AppError("Pending payment not found.", 404);
  return payment;
}

function baseFilter(query = {}) {
  const filter = { voidedAt: null };
  if (query.status) filter.status = query.status;
  if (query.search) {
    const expression = searchRegex(query.search);
    filter.$or = [
      { vehicleNumber: expression },
      { customerName: expression },
      { contact: expression },
      { note: expression },
    ];
  }
  if (query.startDate || query.endDate) {
    filter.dueDate = {};
    if (query.startDate) filter.dueDate.$gte = query.startDate;
    if (query.endDate) filter.dueDate.$lte = query.endDate;
  }
  if (query.overdue) {
    filter.status = filter.status || { $ne: "paid" };
    filter.dueDate = { ...(filter.dueDate || {}), $lt: new Date() };
  }
  return filter;
}

async function totalsFor(filter) {
  const [row] = await PendingPayment.aggregate([
    { $match: filter },
    {
      $facet: {
        totals: [
          {
            $group: {
              _id: null,
              count: { $sum: 1 },
              total: { $sum: "$totalAmount" },
              received: { $sum: "$receivedTotal" },
            },
          },
        ],
        statuses: [{ $group: { _id: "$status", count: { $sum: 1 } } }],
      },
    },
  ]);

  const totals = row?.totals?.[0] || { count: 0, total: 0, received: 0 };
  const statusCounts = { pending: 0, partial: 0, paid: 0 };
  for (const item of row?.statuses || []) {
    if (item._id in statusCounts) statusCounts[item._id] = item.count;
  }

  return {
    count: totals.count,
    total: round(totals.total),
    received: round(totals.received),
    pending: round(totals.total) - round(totals.received),
    statusCounts,
  };
}

export async function listPending(query = {}) {
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.max(1, Number(query.limit) || 20);
  const filter = baseFilter(query);
  const sort = buildSort(query.sort, SORT_FIELDS, "dueDate");

  const [payments, total, totals] = await Promise.all([
    PendingPayment.find(filter).sort(sort).skip(skipFor(page, limit)).limit(limit),
    PendingPayment.countDocuments(filter),
    totalsFor(filter),
  ]);

  return {
    items: payments.map(pendingPaymentDto),
    meta: {
      ...paginationMeta(total, page, limit),
      totals,
      statusCounts: totals.statusCounts,
    },
  };
}

export async function getPending(id) {
  return pendingPaymentDto(await findPending(id));
}

export async function createPending(payload, req) {
  const payment = await PendingPayment.create({
    vehicleNumber: payload.vehicleNumber,
    pageNo: payload.pageNo ?? null,
    customerName: payload.customerName,
    contact: payload.contact || "",
    totalAmount: payload.totalAmount,
    receivedTotal: 0,
    status: "pending",
    dueDate: payload.dueDate ? toStoredDate(payload.dueDate) : null,
    note: payload.note || "",
    createdBy: req.user._id,
  });

  await recordAudit({
    req,
    action: "create",
    entityType: "PendingPayment",
    entityId: payment._id,
    after: pendingPaymentDto(payment),
  });

  return payment;
}

export async function updatePending(id, payload, req) {
  const payment = await findPending(id);
  const before = pendingPaymentDto(payment);

  if (payload.totalAmount !== undefined && payload.totalAmount < payment.receivedTotal) {
    throw new AppError("Total amount cannot be less than the amount already received.", 422);
  }

  for (const field of ["vehicleNumber", "customerName", "contact", "note"]) {
    if (payload[field] !== undefined) payment[field] = payload[field];
  }
  if (payload.pageNo !== undefined) payment.pageNo = payload.pageNo;
  if (payload.totalAmount !== undefined) payment.totalAmount = payload.totalAmount;
  if (payload.dueDate !== undefined) {
    payment.dueDate = payload.dueDate ? toStoredDate(payload.dueDate) : null;
  }

  payment.updatedBy = req.user._id;
  payment.status = derivePendingStatus(payment.totalAmount, payment.receivedTotal);
  await payment.save();

  await recordAudit({
    req,
    action: "update",
    entityType: "PendingPayment",
    entityId: payment._id,
    before,
    after: pendingPaymentDto(payment),
  });

  return payment;
}

export async function voidPending(id, reason, req) {
  const payment = await findPending(id);
  if (Number(payment.receivedTotal) > 0) {
    throw new AppError(
      "This receivable has receipts. Void those receipts before deleting it.",
      409
    );
  }

  const activeReceipts = await PendingPaymentReceipt.countDocuments({
    pendingPaymentId: payment._id,
    voidedAt: null,
  });
  if (activeReceipts > 0) {
    throw new AppError("Void all receipts before deleting this receivable.", 409);
  }

  const before = pendingPaymentDto(payment);
  payment.voidedAt = new Date();
  payment.voidedBy = req.user._id;
  payment.voidReason = reason || "";
  payment.updatedBy = req.user._id;
  await payment.save();

  await recordAudit({
    req,
    action: "void",
    entityType: "PendingPayment",
    entityId: payment._id,
    before,
    after: pendingPaymentDto(payment),
    meta: { reason: reason || "" },
  });

  return true;
}

export async function createReceipt(pendingId, payload, req) {
  const payment = await findPending(pendingId);
  const amount = round(payload.amount);
  const remaining = pendingAmount(payment.totalAmount, payment.receivedTotal);

  if (amount <= 0) throw new AppError("Receipt amount must be greater than zero.", 400);
  if (amount > remaining) {
    throw new AppError(
      `Receipt exceeds the pending amount of PKR ${remaining.toLocaleString("en-PK")}.`,
      422
    );
  }

  const updated = await PendingPayment.findOneAndUpdate(
    {
      _id: payment._id,
      voidedAt: null,
      $expr: { $lte: [{ $add: ["$receivedTotal", amount] }, "$totalAmount"] },
    },
    [
      {
        $set: {
          receivedTotal: { $add: ["$receivedTotal", amount] },
          status: pendingStatusCondition(
            { $add: ["$receivedTotal", amount] },
            "$totalAmount"
          ),
          updatedBy: req.user._id,
          updatedAt: new Date(),
        },
      },
    ],
    { returnDocument: "after", updatePipeline: true }
  );

  if (!updated) {
    const fresh = await PendingPayment.findById(payment._id);
    const freshRemaining = fresh
      ? pendingAmount(fresh.totalAmount, fresh.receivedTotal)
      : 0;
    throw new AppError(
      `Receipt exceeds the pending amount of PKR ${freshRemaining.toLocaleString("en-PK")}.`,
      422
    );
  }

  let receipt;
  try {
    receipt = await PendingPaymentReceipt.create({
      pendingPaymentId: payment._id,
      amount,
      date: payload.date ? toStoredDate(payload.date) : todayStoredDate(),
      method: payload.method || "Bank",
      reference: payload.reference || "",
      note: payload.note || "",
      createdBy: req.user._id,
    });
  } catch (error) {
    await PendingPayment.updateOne({ _id: payment._id }, [
      { $set: { receivedTotal: { $subtract: ["$receivedTotal", amount] } } },
      {
        $set: {
          status: pendingStatusCondition("$receivedTotal", "$totalAmount"),
          updatedAt: new Date(),
        },
      },
    ]);
    throw error;
  }

  await recordAudit({
    req,
    action: "create",
    entityType: "PendingPaymentReceipt",
    entityId: receipt._id,
    before: { pendingPayment: pendingPaymentDto(payment) },
    after: pendingReceiptDto(receipt),
  });

  return { receipt, payment: updated };
}

export async function getReceipt(receiptId) {
  const receipt = await PendingPaymentReceipt.findOne({ _id: receiptId, voidedAt: null });
  if (!receipt) throw new AppError("Receipt not found.", 404);
  return pendingReceiptDto(receipt);
}

export async function listReceipts(pendingId, query = {}) {
  const payment = await PendingPayment.findById(pendingId);
  if (!payment) throw new AppError("Pending payment not found.", 404);

  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.max(1, Number(query.limit) || 20);
  const filter = { pendingPaymentId: payment._id };
  if (!query.includeVoided) filter.voidedAt = null;

  const [items, total] = await Promise.all([
    PendingPaymentReceipt.find(filter)
      .sort({ date: -1, createdAt: -1 })
      .skip(skipFor(page, limit))
      .limit(limit),
    PendingPaymentReceipt.countDocuments(filter),
  ]);

  return {
    items: items.map(pendingReceiptDto),
    meta: paginationMeta(total, page, limit),
  };
}

export async function voidReceipt(receiptId, reason, req) {
  const receipt = await PendingPaymentReceipt.findOne({ _id: receiptId, voidedAt: null });
  if (!receipt) throw new AppError("Receipt not found.", 404);

  const before = pendingReceiptDto(receipt);
  receipt.voidedAt = new Date();
  receipt.voidedBy = req.user._id;
  receipt.voidReason = reason || "";
  await receipt.save();

  const updated = await PendingPayment.findOneAndUpdate(
    {
      _id: receipt.pendingPaymentId,
      $expr: { $gte: ["$receivedTotal", receipt.amount] },
    },
    [
      { $set: { receivedTotal: { $subtract: ["$receivedTotal", receipt.amount] } } },
      {
        $set: {
          status: pendingStatusCondition("$receivedTotal", "$totalAmount"),
          updatedBy: req.user._id,
          updatedAt: new Date(),
        },
      },
    ],
    { returnDocument: "after", updatePipeline: true }
  );

  if (!updated) {
    receipt.voidedAt = null;
    receipt.voidedBy = null;
    receipt.voidReason = "";
    await receipt.save();
    throw new AppError("The receivable ledger is out of sync. No changes were made.", 409);
  }

  await recordAudit({
    req,
    action: "void",
    entityType: "PendingPaymentReceipt",
    entityId: receipt._id,
    before,
    after: pendingReceiptDto(receipt),
    meta: { reason: reason || "", pendingPaymentId: String(receipt.pendingPaymentId) },
  });

  return true;
}

export async function getSummary() {
  const filter = { voidedAt: null };
  const [totals, statusRows, overdue] = await Promise.all([
    totalsFor(filter),
    PendingPayment.aggregate([
      { $match: filter },
      { $group: { _id: "$status", count: { $sum: 1 }, total: { $sum: "$totalAmount" } } },
    ]),
    PendingPayment.countDocuments({
      voidedAt: null,
      status: { $ne: "paid" },
      dueDate: { $lt: new Date(Date.now() - 30 * DAY_MS) },
    }),
  ]);

  return {
    ...totals,
    overdueMoreThan30Days: overdue,
    statusRows: statusRows.map((row) => ({
      status: row._id,
      count: row.count,
      total: round(row.total),
    })),
  };
}

export const pendingPaymentService = {
  listPending,
  getPending,
  createPending,
  updatePending,
  voidPending,
  createReceipt,
  getReceipt,
  listReceipts,
  voidReceipt,
  getSummary,
};
