import { BankAccount } from "./bank-account.model.js";
import { BankTransaction } from "./bank-transaction.model.js";
import { AppError } from "../../utils/AppError.js";
import { recordAudit } from "../../utils/audit.js";
import { buildSort, paginationMeta, searchRegex, skipFor } from "../../utils/query.js";
import { monthKeyNow, monthRangeUtc, toStoredDate, todayStoredDate } from "../../utils/month.js";

const SORT_FIELDS = ["name", "short", "openingBalance", "createdAt", "updatedAt"];
const TRANSACTION_SORT_FIELDS = ["date", "amount", "name", "createdAt"];

function round(value) {
  return Math.round(Number(value) || 0);
}

function accountDto(account, stats = {}) {
  const received = round(stats.received);
  const sent = round(stats.sent);
  return {
    id: String(account._id),
    name: account.name,
    short: account.short,
    accountTitle: account.accountTitle,
    accountNumber: account.accountNumber,
    type: account.type || "",
    openingBalance: round(account.openingBalance),
    received,
    sent,
    balance: round(account.openingBalance) + received - sent,
    tone: account.tone || "",
    isActive: account.isActive !== false,
    createdAt: account.createdAt,
    updatedAt: account.updatedAt,
  };
}

function transactionDto(transaction) {
  return {
    id: String(transaction._id),
    accountId: String(transaction.accountId),
    date: transaction.date,
    type: transaction.type,
    name: transaction.name,
    description: transaction.description || "",
    amount: round(transaction.amount),
    reference: transaction.reference || "",
    attachmentUrl: transaction.attachmentUrl || "",
    attachmentPublicId: transaction.attachmentPublicId || "",
    voidedAt: transaction.voidedAt || null,
    createdAt: transaction.createdAt,
    updatedAt: transaction.updatedAt,
  };
}

async function statsByAccount(accountIds) {
  if (!accountIds.length) return new Map();
  const rows = await BankTransaction.aggregate([
    { $match: { voidedAt: null, accountId: { $in: accountIds } } },
    {
      $group: {
        _id: "$accountId",
        received: {
          $sum: { $cond: [{ $eq: ["$type", "received"] }, "$amount", 0] },
        },
        sent: {
          $sum: { $cond: [{ $eq: ["$type", "sent"] }, "$amount", 0] },
        },
      },
    },
  ]);
  return new Map(rows.map((row) => [String(row._id), row]));
}

async function findAccount(id) {
  const account = await BankAccount.findById(id);
  if (!account) throw new AppError("Bank account not found.", 404);
  return account;
}

export async function listAccounts(query = {}) {
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.max(1, Number(query.limit) || 20);
  const filter = {};
  if (query.isActive !== undefined) filter.isActive = query.isActive;
  if (query.search) {
    const expression = searchRegex(query.search);
    filter.$or = [
      { name: expression },
      { short: expression },
      { accountTitle: expression },
      { accountNumber: expression },
    ];
  }

  const sort = buildSort(query.sort, SORT_FIELDS, "name");
  const [accounts, total] = await Promise.all([
    BankAccount.find(filter).sort(sort).skip(skipFor(page, limit)).limit(limit),
    BankAccount.countDocuments(filter),
  ]);
  const stats = await statsByAccount(accounts.map((account) => account._id));

  return {
    items: accounts.map((account) => accountDto(account, stats.get(String(account._id)))),
    meta: paginationMeta(total, page, limit),
  };
}

export async function getAccount(id) {
  const account = await findAccount(id);
  const stats = await statsByAccount([account._id]);
  return accountDto(account, stats.get(String(account._id)));
}

export async function createAccount(payload, req) {
  const account = await BankAccount.create({
    name: payload.name,
    short: payload.short,
    accountTitle: payload.accountTitle,
    accountNumber: payload.accountNumber,
    type: payload.type || "",
    openingBalance: payload.openingBalance ?? 0,
    tone: payload.tone || "",
    isActive: payload.isActive ?? true,
  });

  await recordAudit({
    req,
    action: "create",
    entityType: "BankAccount",
    entityId: account._id,
    after: accountDto(account),
  });

  return account;
}

export async function updateAccount(id, payload, req) {
  const account = await findAccount(id);
  const before = accountDto(account);
  for (const field of [
    "name",
    "short",
    "accountTitle",
    "accountNumber",
    "type",
    "openingBalance",
    "tone",
    "isActive",
  ]) {
    if (payload[field] !== undefined) account[field] = payload[field];
  }
  await account.save();

  await recordAudit({
    req,
    action: "update",
    entityType: "BankAccount",
    entityId: account._id,
    before,
    after: accountDto(account),
  });

  return account;
}

export async function listTransactions(accountId, query = {}) {
  await findAccount(accountId);
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.max(1, Number(query.limit) || 20);
  const filter = { accountId };
  if (!query.includeVoided) filter.voidedAt = null;
  if (query.type) filter.type = query.type;
  if (query.search) {
    const expression = searchRegex(query.search);
    filter.$or = [
      { name: expression },
      { description: expression },
      { reference: expression },
    ];
  }
  if (query.startDate || query.endDate) {
    filter.date = {};
    if (query.startDate) filter.date.$gte = query.startDate;
    if (query.endDate) filter.date.$lte = query.endDate;
  }

  const sort = buildSort(query.sort, TRANSACTION_SORT_FIELDS, "-date");
  const [items, total] = await Promise.all([
    BankTransaction.find(filter).sort(sort).skip(skipFor(page, limit)).limit(limit),
    BankTransaction.countDocuments(filter),
  ]);

  return {
    items: items.map(transactionDto),
    meta: paginationMeta(total, page, limit),
  };
}

export async function createTransaction(accountId, payload, req) {
  await findAccount(accountId);
  const transaction = await BankTransaction.create({
    accountId,
    date: payload.date ? toStoredDate(payload.date) : todayStoredDate(),
    type: payload.type,
    name: payload.name,
    description: payload.description || "",
    amount: payload.amount,
    reference: payload.reference || "",
    attachmentUrl: payload.attachmentUrl || "",
    attachmentPublicId: payload.attachmentPublicId || "",
    createdBy: req.user._id,
  });

  await recordAudit({
    req,
    action: "create",
    entityType: "BankTransaction",
    entityId: transaction._id,
    after: transactionDto(transaction),
    meta: { accountId: String(accountId) },
  });

  return transaction;
}

export async function updateTransaction(id, payload, req) {
  const transaction = await BankTransaction.findOne({ _id: id, voidedAt: null });
  if (!transaction) throw new AppError("Bank transaction not found.", 404);

  const before = transactionDto(transaction);
  for (const field of [
    "type",
    "name",
    "description",
    "amount",
    "reference",
    "attachmentUrl",
    "attachmentPublicId",
  ]) {
    if (payload[field] !== undefined) transaction[field] = payload[field];
  }
  if (payload.date !== undefined) {
    transaction.date = payload.date ? toStoredDate(payload.date) : transaction.date;
  }
  await transaction.save();

  await recordAudit({
    req,
    action: "update",
    entityType: "BankTransaction",
    entityId: transaction._id,
    before,
    after: transactionDto(transaction),
  });

  return transaction;
}

export async function voidTransaction(id, reason, req) {
  const transaction = await BankTransaction.findOne({ _id: id, voidedAt: null });
  if (!transaction) throw new AppError("Bank transaction not found.", 404);

  const before = transactionDto(transaction);
  transaction.voidedAt = new Date();
  transaction.voidedBy = req.user._id;
  transaction.voidReason = reason || "";
  await transaction.save();

  await recordAudit({
    req,
    action: "void",
    entityType: "BankTransaction",
    entityId: transaction._id,
    before,
    after: transactionDto(transaction),
    meta: { reason: reason || "" },
  });

  return true;
}

export async function getSummary(requestedMonth) {
  const monthKey = requestedMonth || monthKeyNow();
  const { start, end } = monthRangeUtc(monthKey);
  const accounts = await BankAccount.find().sort({ name: 1 });

  const rows = await BankTransaction.aggregate([
    { $match: { voidedAt: null } },
    {
      $group: {
        _id: "$accountId",
        beforeReceived: {
          $sum: {
            $cond: [
              { $and: [{ $eq: ["$type", "received"] }, { $lt: ["$date", start] }] },
              "$amount",
              0,
            ],
          },
        },
        beforeSent: {
          $sum: {
            $cond: [
              { $and: [{ $eq: ["$type", "sent"] }, { $lt: ["$date", start] }] },
              "$amount",
              0,
            ],
          },
        },
        monthReceived: {
          $sum: {
            $cond: [
              {
                $and: [
                  { $eq: ["$type", "received"] },
                  { $gte: ["$date", start] },
                  { $lt: ["$date", end] },
                ],
              },
              "$amount",
              0,
            ],
          },
        },
        monthSent: {
          $sum: {
            $cond: [
              {
                $and: [
                  { $eq: ["$type", "sent"] },
                  { $gte: ["$date", start] },
                  { $lt: ["$date", end] },
                ],
              },
              "$amount",
              0,
            ],
          },
        },
      },
    },
  ]);

  const stats = new Map(rows.map((row) => [String(row._id), row]));
  const totals = {
    opening: 0,
    received: 0,
    sent: 0,
    closing: 0,
  };

  const items = accounts.map((account) => {
    const stat = stats.get(String(account._id)) || {};
    const opening =
      round(account.openingBalance) + round(stat.beforeReceived) - round(stat.beforeSent);
    const received = round(stat.monthReceived);
    const sent = round(stat.monthSent);
    const closing = opening + received - sent;
    totals.opening += opening;
    totals.received += received;
    totals.sent += sent;
    totals.closing += closing;
    return {
      id: String(account._id),
      name: account.name,
      short: account.short,
      accountNumber: account.accountNumber,
      openingBalance: round(account.openingBalance),
      opening,
      received,
      sent,
      closing,
    };
  });

  return { monthKey, accounts: items, totals };
}

export const bankAccountService = {
  listAccounts,
  getAccount,
  createAccount,
  updateAccount,
  listTransactions,
  createTransaction,
  updateTransaction,
  voidTransaction,
  getSummary,
  transactionDto,
};
