import { Investment } from "./investment.model.js";
import { BankAccount } from "../bank-accounts/bank-account.model.js";
import { AppError } from "../../utils/AppError.js";
import { recordAudit } from "../../utils/audit.js";
import { buildSort, paginationMeta, searchRegex, skipFor } from "../../utils/query.js";
import { monthKeyNow, monthRangeUtc, toStoredDate, todayStoredDate } from "../../utils/month.js";

const SORT_FIELDS = ["date", "title", "category", "amount", "method", "createdAt"];

function round(value) {
  return Math.max(0, Math.round(Number(value) || 0));
}

export function investmentDto(investment) {
  return {
    id: String(investment._id || investment.id),
    date: investment.date,
    title: investment.title,
    description: investment.description || "",
    category: investment.category,
    amount: round(investment.amount),
    method: investment.method,
    bankAccountId: investment.bankAccountId ? String(investment.bankAccountId) : null,
    attachmentUrl: investment.attachmentUrl || "",
    attachmentPublicId: investment.attachmentPublicId || "",
    voidedAt: investment.voidedAt || null,
    createdAt: investment.createdAt,
    updatedAt: investment.updatedAt,
  };
}

async function findInvestment(id) {
  const investment = await Investment.findOne({ _id: id, voidedAt: null });
  if (!investment) throw new AppError("Investment not found.", 404);
  return investment;
}

async function validateAccount(bankAccountId) {
  if (!bankAccountId) return;
  const exists = await BankAccount.exists({ _id: bankAccountId });
  if (!exists) throw new AppError("Bank account not found.", 404);
}

export async function listInvestments(query = {}) {
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.max(1, Number(query.limit) || 20);
  const filter = { voidedAt: null };

  if (query.category) filter.category = query.category;
  if (query.method) filter.method = query.method;
  if (query.search) {
    const expression = searchRegex(query.search);
    filter.$or = [
      { title: expression },
      { description: expression },
      { category: expression },
    ];
  }
  if (query.startDate || query.endDate) {
    filter.date = {};
    if (query.startDate) filter.date.$gte = query.startDate;
    if (query.endDate) filter.date.$lte = query.endDate;
  }

  const sort = buildSort(query.sort, SORT_FIELDS, "-date");
  const [items, total] = await Promise.all([
    Investment.find(filter).sort(sort).skip(skipFor(page, limit)).limit(limit),
    Investment.countDocuments(filter),
  ]);

  return {
    items: items.map(investmentDto),
    meta: paginationMeta(total, page, limit),
  };
}

export async function createInvestment(payload, req) {
  await validateAccount(payload.bankAccountId);
  const investment = await Investment.create({
    date: payload.date ? toStoredDate(payload.date) : todayStoredDate(),
    title: payload.title,
    description: payload.description || "",
    category: payload.category,
    amount: payload.amount,
    method: payload.method || "Bank Transfer",
    bankAccountId: payload.bankAccountId || null,
    attachmentUrl: payload.attachmentUrl || "",
    attachmentPublicId: payload.attachmentPublicId || "",
    createdBy: req.user._id,
  });

  await recordAudit({
    req,
    action: "create",
    entityType: "Investment",
    entityId: investment._id,
    after: investmentDto(investment),
  });

  return investment;
}

export async function updateInvestment(id, payload, req) {
  const investment = await findInvestment(id);
  const before = investmentDto(investment);

  if (payload.bankAccountId !== undefined) {
    await validateAccount(payload.bankAccountId);
  }

  for (const field of [
    "title",
    "description",
    "category",
    "amount",
    "method",
    "bankAccountId",
    "attachmentUrl",
    "attachmentPublicId",
  ]) {
    if (payload[field] !== undefined) investment[field] = payload[field];
  }
  if (payload.date !== undefined) {
    investment.date = payload.date ? toStoredDate(payload.date) : investment.date;
  }

  investment.updatedBy = req.user._id;
  await investment.save();

  await recordAudit({
    req,
    action: "update",
    entityType: "Investment",
    entityId: investment._id,
    before,
    after: investmentDto(investment),
  });

  return investment;
}

export async function voidInvestment(id, reason, req) {
  const investment = await findInvestment(id);
  const before = investmentDto(investment);
  investment.voidedAt = new Date();
  investment.voidedBy = req.user._id;
  investment.voidReason = reason || "";
  investment.updatedBy = req.user._id;
  await investment.save();

  await recordAudit({
    req,
    action: "void",
    entityType: "Investment",
    entityId: investment._id,
    before,
    after: investmentDto(investment),
    meta: { reason: reason || "" },
  });

  return true;
}

export async function getInvestmentSummary(requestedMonth) {
  const monthKey = requestedMonth || monthKeyNow();
  const { start, end } = monthRangeUtc(monthKey);

  const [overall, categoryRows, methodRows, monthRow] = await Promise.all([
    Investment.aggregate([
      { $match: { voidedAt: null } },
      { $group: { _id: null, count: { $sum: 1 }, total: { $sum: "$amount" } } },
    ]),
    Investment.aggregate([
      { $match: { voidedAt: null } },
      {
        $group: {
          _id: "$category",
          count: { $sum: 1 },
          total: { $sum: "$amount" },
        },
      },
      { $sort: { total: -1 } },
    ]),
    Investment.aggregate([
      { $match: { voidedAt: null } },
      { $group: { _id: "$method", count: { $sum: 1 }, total: { $sum: "$amount" } } },
    ]),
    Investment.aggregate([
      { $match: { voidedAt: null, date: { $gte: start, $lt: end } } },
      { $group: { _id: null, count: { $sum: 1 }, total: { $sum: "$amount" } } },
    ]),
  ]);

  const totals = overall[0] || { count: 0, total: 0 };
  const month = monthRow[0] || { count: 0, total: 0 };
  const byMethod = { "Bank Transfer": 0, Cash: 0, Cheque: 0 };
  const methodCounts = { "Bank Transfer": 0, Cash: 0, Cheque: 0 };
  for (const row of methodRows) {
    if (row._id in byMethod) {
      byMethod[row._id] = round(row.total);
      methodCounts[row._id] = row.count;
    }
  }

  const vehicles = categoryRows
    .filter((row) => row._id === "Vehicle Purchase")
    .reduce((sum, row) => sum + round(row.total), 0);

  return {
    monthKey,
    count: totals.count,
    total: round(totals.total),
    thisMonthCount: month.count,
    thisMonth: round(month.total),
    vehicles,
    cash: byMethod.Cash,
    bank: byMethod["Bank Transfer"] + byMethod.Cheque,
    methodTotals: byMethod,
    methodCounts,
    categories: categoryRows.map((row) => ({
      category: row._id,
      count: row.count,
      total: round(row.total),
    })),
  };
}

export const investmentService = {
  listInvestments,
  createInvestment,
  updateInvestment,
  voidInvestment,
  getInvestmentSummary,
  investmentDto,
};
