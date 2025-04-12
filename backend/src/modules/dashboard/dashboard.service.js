import { Staff } from "../staff/staff.model.js";
import { SalaryMonth } from "../salaries/salary-month.model.js";
import { PendingPayment } from "../pending-payments/pending-payment.model.js";
import { BankAccount } from "../bank-accounts/bank-account.model.js";
import { BankTransaction } from "../bank-accounts/bank-transaction.model.js";
import { Investment } from "../investments/investment.model.js";
import { SparePart } from "../spare-parts/spare-part.model.js";
import { AuditLog } from "../../utils/audit.model.js";
import { buildSort, paginationMeta, skipFor } from "../../utils/query.js";
import {
  TIME_ZONE,
  addMonths,
  lastMonthKeys,
  monthKeyNow,
  monthRangeUtc,
} from "../../utils/month.js";
import { pendingAmount } from "../../utils/finance.js";

function round(value) {
  return Math.round(Number(value) || 0);
}

const DAY_MS = 24 * 60 * 60 * 1000;

async function getStaffStats() {
  const rows = await Staff.aggregate([
    { $group: { _id: "$status", count: { $sum: 1 }, salary: { $sum: "$salary" } } },
  ]);
  const stats = { active: 0, stopped: 0, total: 0, baseSalary: 0 };
  for (const row of rows) {
    if (row._id in stats) stats[row._id] = row.count;
    stats.total += row.count;
    stats.baseSalary += round(row.salary);
  }
  return stats;
}

async function getPayrollStats(monthKey) {
  const [row] = await SalaryMonth.aggregate([
    { $match: { voidedAt: null, monthKey } },
    {
      $group: {
        _id: null,
        count: { $sum: 1 },
        salary: { $sum: "$salary" },
        advance: { $sum: "$advance" },
        debit: { $sum: "$debit" },
        paidTotal: { $sum: "$paidTotal" },
        dueCount: {
          $sum: {
            $cond: [
              {
                $gt: [
                  {
                    $subtract: [
                      { $subtract: [{ $subtract: ["$salary", "$advance"] }, "$debit"] },
                      "$paidTotal",
                    ],
                  },
                  0,
                ],
              },
              1,
              0,
            ],
          },
        },
      },
    },
  ]);

  const base = row || {
    count: 0,
    salary: 0,
    advance: 0,
    debit: 0,
    paidTotal: 0,
    dueCount: 0,
  };
  const net = Math.max(0, round(base.salary) - round(base.advance) - round(base.debit));
  const paid = round(base.advance) + round(base.paidTotal);
  const remaining = Math.max(0, net - round(base.paidTotal));

  return {
    monthKey,
    count: base.count,
    salary: round(base.salary),
    advance: round(base.advance),
    debit: round(base.debit),
    net,
    paid,
    amountPaid: round(base.paidTotal),
    remaining,
    dueCount: base.dueCount,
  };
}

async function getReceivableStats() {
  const [row] = await PendingPayment.aggregate([
    { $match: { voidedAt: null } },
    {
      $group: {
        _id: null,
        count: { $sum: 1 },
        total: { $sum: "$totalAmount" },
        received: { $sum: "$receivedTotal" },
        pendingCount: {
          $sum: { $cond: [{ $in: ["$status", ["pending", "partial"]] }, 1, 0] },
        },
        paidCount: { $sum: { $cond: [{ $eq: ["$status", "paid"] }, 1, 0] } },
      },
    },
  ]);

  const base = row || {
    count: 0,
    total: 0,
    received: 0,
    pendingCount: 0,
    paidCount: 0,
  };
  const overdueCount = await PendingPayment.countDocuments({
    voidedAt: null,
    status: { $ne: "paid" },
    dueDate: { $lt: new Date(Date.now() - 30 * DAY_MS) },
  });

  return {
    count: base.count,
    total: round(base.total),
    received: round(base.received),
    pending: Math.max(0, round(base.total) - round(base.received)),
    pendingCount: base.pendingCount,
    paidCount: base.paidCount,
    overdueCount,
  };
}

async function getBankStats(monthKey) {
  const { start, end } = monthRangeUtc(monthKey);
  const [accounts, rows] = await Promise.all([
    BankAccount.aggregate([{ $group: { _id: null, opening: { $sum: "$openingBalance" } } }]),
    BankTransaction.aggregate([
      { $match: { voidedAt: null } },
      {
        $group: {
          _id: null,
          received: {
            $sum: { $cond: [{ $eq: ["$type", "received"] }, "$amount", 0] },
          },
          sent: {
            $sum: { $cond: [{ $eq: ["$type", "sent"] }, "$amount", 0] },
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
    ]),
  ]);

  const opening = round(accounts[0]?.opening);
  const totals = rows[0] || {
    received: 0,
    sent: 0,
    monthReceived: 0,
    monthSent: 0,
  };

  return {
    accountCount: await BankAccount.countDocuments(),
    opening,
    received: round(totals.received),
    sent: round(totals.sent),
    balance: opening + round(totals.received) - round(totals.sent),
    monthReceived: round(totals.monthReceived),
    monthSent: round(totals.monthSent),
  };
}

async function getInvestmentStats(monthKey) {
  const { start, end } = monthRangeUtc(monthKey);
  const [overall, monthRow] = await Promise.all([
    Investment.aggregate([
      { $match: { voidedAt: null } },
      { $group: { _id: null, count: { $sum: 1 }, total: { $sum: "$amount" } } },
    ]),
    Investment.aggregate([
      { $match: { voidedAt: null, date: { $gte: start, $lt: end } } },
      { $group: { _id: null, count: { $sum: 1 }, total: { $sum: "$amount" } } },
    ]),
  ]);
  const total = overall[0] || { count: 0, total: 0 };
  const month = monthRow[0] || { count: 0, total: 0 };
  return {
    count: total.count,
    total: round(total.total),
    thisMonthCount: month.count,
    thisMonth: round(month.total),
  };
}

async function getSparePartStats(monthKey) {
  const { start, end } = monthRangeUtc(monthKey);
  const [overall, pending, monthRow] = await Promise.all([
    SparePart.aggregate([
      { $group: { _id: null, count: { $sum: 1 }, total: { $sum: "$total" } } },
    ]),
    SparePart.aggregate([
      { $match: { status: "Pending" } },
      { $group: { _id: null, count: { $sum: 1 }, total: { $sum: "$total" } } },
    ]),
    SparePart.aggregate([
      { $match: { date: { $gte: start, $lt: end } } },
      { $group: { _id: null, count: { $sum: 1 }, total: { $sum: "$total" } } },
    ]),
  ]);
  const total = overall[0] || { count: 0, total: 0 };
  const pendingRow = pending[0] || { count: 0, total: 0 };
  const month = monthRow[0] || { count: 0, total: 0 };
  return {
    count: total.count,
    total: round(total.total),
    pendingCount: pendingRow.count,
    pendingAmount: round(pendingRow.total),
    thisMonthCount: month.count,
    thisMonth: round(month.total),
  };
}

async function getMonthlySavings(months = 12) {
  const keys = lastMonthKeys(months);
  const first = keys[0];
  const start = monthRangeUtc(first).start;
  const last = keys[keys.length - 1];
  const end = monthRangeUtc(last).end;

  const rows = await BankTransaction.aggregate([
    {
      $match: {
        voidedAt: null,
        date: { $gte: start, $lt: end },
      },
    },
    {
      $group: {
        _id: {
          $dateToString: { format: "%Y-%m", date: "$date", timezone: TIME_ZONE },
        },
        received: { $sum: { $cond: [{ $eq: ["$type", "received"] }, "$amount", 0] } },
        sent: { $sum: { $cond: [{ $eq: ["$type", "sent"] }, "$amount", 0] } },
      },
    },
  ]);

  const byKey = new Map(
    rows.map((row) => [row._id, round(row.received) - round(row.sent)])
  );
  const shortFormatter = new Intl.DateTimeFormat("en-GB", {
    month: "short",
    timeZone: "UTC",
  });

  return keys.map((key) => {
    const [year, month] = key.split("-").map(Number);
    const date = new Date(Date.UTC(year, month - 1, 1));
    return {
      key,
      month: shortFormatter.format(date),
      year,
      value: byKey.get(key) || 0,
    };
  });
}

function auditDto(log) {
  return {
    id: String(log._id),
    action: log.action,
    entityType: log.entityType,
    entityId: log.entityId ? String(log.entityId) : null,
    actor: log.actorId
      ? {
          id: String(log.actorId._id || log.actorId),
          name: log.actorId.name || "",
          role: log.actorId.role || "",
        }
      : null,
    meta: log.meta || null,
    ip: log.ip || "",
    createdAt: log.createdAt,
  };
}

export async function getDashboardSummary() {
  const monthKey = monthKeyNow();

  const [staff, payroll, receivables, banks, investments, spareParts, monthlySavings] =
    await Promise.all([
      getStaffStats(),
      getPayrollStats(monthKey),
      getReceivableStats(),
      getBankStats(monthKey),
      getInvestmentStats(monthKey),
      getSparePartStats(monthKey),
      getMonthlySavings(12),
    ]);

  const recentActivity = await AuditLog.find()
    .sort({ createdAt: -1 })
    .limit(8)
    .populate("actorId", "name role")
    .lean();

  return {
    generatedAt: new Date(),
    monthKey,
    staff,
    payroll,
    receivables,
    banks,
    investments,
    spareParts,
    monthlySavings,
    recentActivity: recentActivity.map(auditDto),
    totals: {
      netWorthHint: banks.balance + receivables.pending - spareParts.pendingAmount,
      outstandingPayroll: payroll.remaining,
      receivablesPending: receivables.pending,
    },
  };
}

export async function listActivity(query = {}) {
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.max(1, Number(query.limit) || 20);
  const filter = {};
  if (query.action) filter.action = query.action;
  if (query.entityType) filter.entityType = query.entityType;

  const sort = buildSort(query.sort, ["createdAt", "action", "entityType"], "-createdAt");
  const [items, total] = await Promise.all([
    AuditLog.find(filter)
      .sort(sort)
      .skip(skipFor(page, limit))
      .limit(limit)
      .populate("actorId", "name role")
      .lean(),
    AuditLog.countDocuments(filter),
  ]);

  return {
    items: items.map(auditDto),
    meta: paginationMeta(total, page, limit),
  };
}

export const dashboardService = { getDashboardSummary, listActivity };
