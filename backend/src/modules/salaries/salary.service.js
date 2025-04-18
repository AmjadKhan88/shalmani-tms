import { SalaryMonth } from "./salary-month.model.js";
import { SalaryPayment } from "./salary-payment.model.js";
import { Staff } from "../staff/staff.model.js";
import { AppError } from "../../utils/AppError.js";
import { recordAudit } from "../../utils/audit.js";
import { buildSort, paginationMeta, skipFor } from "../../utils/query.js";
import { effectiveMonthlySalary, salaryNet } from "../../utils/salary.js";
import {
  monthFirstStoredDate,
  monthKeyNow,
  monthLabel,
  toStoredDate,
} from "../../utils/month.js";
import { toCsv } from "../../utils/csv.js";
import { slugify } from "../../utils/slug.js";

function round(value) {
  return Math.max(0, Math.round(Number(value) || 0));
}

export function salaryMonthDto(month) {
  if (!month) return null;
  const salary = round(month.salary);
  const advance = round(month.advance);
  const debit = round(month.debit);
  const amountPaid = round(month.paidTotal);
  const net = salaryNet(salary, advance, debit);
  return {
    id: String(month._id || month.id),
    staffId: String(month.staffId),
    monthKey: month.monthKey,
    date: month.date,
    salary,
    description: month.description || "Monthly Salary",
    advance,
    debit,
    net,
    amountPaid,
    paid: advance + amountPaid,
    remaining: Math.max(0, net - amountPaid),
    note: month.note || "",
    method: month.method || "Bank",
    voidedAt: month.voidedAt || null,
    createdAt: month.createdAt,
    updatedAt: month.updatedAt,
  };
}

export function salaryPaymentDto(payment) {
  if (!payment) return null;
  return {
    id: String(payment._id || payment.id),
    staffId: String(payment.staffId),
    salaryMonthId: String(payment.salaryMonthId),
    amount: round(payment.amount),
    date: payment.date,
    method: payment.method || "Bank",
    reference: payment.reference || "",
    note: payment.note || "",
    voidedAt: payment.voidedAt || null,
    createdAt: payment.createdAt,
  };
}

function staffSummary(staff) {
  return {
    id: String(staff._id),
    name: staff.name,
    role: staff.role,
    status: staff.status,
    salary: round(staff.salary),
    daysWorked: staff.daysWorked,
    deduction: round(staff.deduction),
    effectiveSalary: effectiveMonthlySalary(staff),
    photoUrl: staff.photoUrl || "",
    phone: staff.phone || "",
    note: staff.note || "",
  };
}

async function findStaff(staffId) {
  const staff = await Staff.findById(staffId);
  if (!staff) throw new AppError("Staff member not found.", 404);
  return staff;
}

async function findActiveMonth(monthId) {
  const month = await SalaryMonth.findOne({ _id: monthId, voidedAt: null });
  if (!month) throw new AppError("Salary record not found.", 404);
  return month;
}

export async function getAccount(staffId, requestedMonth) {
  const staff = await findStaff(staffId);
  const currentMonthKey = requestedMonth || monthKeyNow();

  const months = await SalaryMonth.find({ staffId, voidedAt: null }).sort({
    monthKey: -1,
  });
  const records = months.map(salaryMonthDto);
  const currentRecord = records.find((record) => record.monthKey === currentMonthKey);

  const fallbackSalary = effectiveMonthlySalary(staff);
  const current =
    currentRecord ||
    {
      id: null,
      staffId: String(staff._id),
      monthKey: currentMonthKey,
      date: monthFirstStoredDate(currentMonthKey),
      salary: fallbackSalary,
      description: "Monthly Salary",
      advance: 0,
      debit: 0,
      net: fallbackSalary,
      amountPaid: 0,
      paid: 0,
      remaining: fallbackSalary,
      note: "",
      method: "Bank",
      isPlaceholder: true,
      voidedAt: null,
    };

  const totals = records.reduce(
    (sum, record) => {
      sum.advance += record.advance;
      sum.debit += record.debit;
      sum.net += record.net;
      sum.amountPaid += record.amountPaid;
      sum.paid += record.paid;
      sum.remaining += record.remaining;
      return sum;
    },
    { advance: 0, debit: 0, net: 0, amountPaid: 0, paid: 0, remaining: 0 }
  );

  return {
    driver: staffSummary(staff),
    monthKey: currentMonthKey,
    current,
    totals,
    records,
  };
}

export async function listMonths(staffId, query = {}) {
  await findStaff(staffId);
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.max(1, Number(query.limit) || 20);
  const filter = { staffId, voidedAt: null };
  const sort = buildSort(query.sort, ["monthKey", "date", "salary", "createdAt"], "-monthKey");

  const [items, total] = await Promise.all([
    SalaryMonth.find(filter).sort(sort).skip(skipFor(page, limit)).limit(limit),
    SalaryMonth.countDocuments(filter),
  ]);

  return {
    items: items.map(salaryMonthDto),
    meta: paginationMeta(total, page, limit),
  };
}

export async function createMonth(staffId, payload, req) {
  const staff = await findStaff(staffId);
  const monthKey = payload.monthKey;
  const existing = await SalaryMonth.findOne({ staffId, monthKey, voidedAt: null });
  if (existing) {
    throw new AppError(`A salary record already exists for ${monthLabel(monthKey)}.`, 409);
  }

  const salary = payload.salary ?? effectiveMonthlySalary(staff);
  const advance = payload.advance ?? 0;
  const debit = payload.debit ?? 0;
  if (advance + debit > salary) {
    throw new AppError("Advance and debit cannot be more than the monthly salary.", 422);
  }

  let month;
  try {
    month = await SalaryMonth.create({
      staffId,
      monthKey,
      date: payload.date ? toStoredDate(payload.date) : monthFirstStoredDate(monthKey),
      salary,
      description: payload.description || "Monthly Salary",
      advance,
      debit,
      paidTotal: 0,
      note: payload.note || "",
      method: payload.method || "Bank",
      createdBy: req.user._id,
    });
  } catch (error) {
    if (error.code === 11000) {
      throw new AppError(`A salary record already exists for ${monthLabel(monthKey)}.`, 409);
    }
    throw error;
  }

  await recordAudit({
    req,
    action: "create",
    entityType: "SalaryMonth",
    entityId: month._id,
    after: salaryMonthDto(month),
  });

  return month;
}

export async function updateMonth(monthId, payload, req) {
  const month = await findActiveMonth(monthId);
  const before = salaryMonthDto(month);
  const previousMonthKey = month.monthKey;

  for (const field of ["salary", "advance", "debit", "description", "note", "method"]) {
    if (payload[field] !== undefined) month[field] = payload[field];
  }

  if (payload.monthKey !== undefined) month.monthKey = payload.monthKey;

  if (payload.date !== undefined) {
    month.date = payload.date ? toStoredDate(payload.date) : monthFirstStoredDate(month.monthKey);
  } else if (month.monthKey !== previousMonthKey) {
    month.date = monthFirstStoredDate(month.monthKey);
  }

  const net = salaryNet(month.salary, month.advance, month.debit);
  if (month.advance + month.debit > month.salary) {
    throw new AppError("Advance and debit cannot be more than the monthly salary.", 422);
  }
  if (net < month.paidTotal) {
    throw new AppError(
      "The updated net salary cannot be less than the amount already paid.",
      422
    );
  }

  month.updatedBy = req.user._id;

  try {
    await month.save();
  } catch (error) {
    if (error.code === 11000) {
      throw new AppError(
        `A salary record already exists for ${monthLabel(month.monthKey)}.`,
        409
      );
    }
    throw error;
  }

  await recordAudit({
    req,
    action: "update",
    entityType: "SalaryMonth",
    entityId: month._id,
    before,
    after: salaryMonthDto(month),
  });

  return month;
}

export async function voidMonth(monthId, reason, req) {
  const month = await findActiveMonth(monthId);
  const activePayments = await SalaryPayment.countDocuments({
    salaryMonthId: month._id,
    voidedAt: null,
  });

  if (activePayments > 0) {
    throw new AppError(
      "This salary record has payments. Void those payments before deleting the record.",
      409
    );
  }
  if (Number(month.paidTotal) > 0) {
    throw new AppError(
      "The salary record still has a paid balance. Reconcile payments before deleting it.",
      409
    );
  }

  const before = salaryMonthDto(month);
  month.voidedAt = new Date();
  month.voidedBy = req.user._id;
  month.voidReason = reason || "";
  month.updatedBy = req.user._id;
  await month.save();

  await recordAudit({
    req,
    action: "void",
    entityType: "SalaryMonth",
    entityId: month._id,
    before,
    after: salaryMonthDto(month),
    meta: { reason: reason || "" },
  });

  return true;
}

export async function createPayment(monthId, payload, req) {
  const month = await findActiveMonth(monthId);
  const amount = round(payload.amount);
  const net = salaryNet(month.salary, month.advance, month.debit);
  const remaining = Math.max(0, net - round(month.paidTotal));

  if (amount <= 0) throw new AppError("Payment amount must be greater than zero.", 400);
  if (amount > remaining) {
    throw new AppError(
      `Payment exceeds the remaining balance of PKR ${remaining.toLocaleString("en-PK")}.`,
      422
    );
  }

  // Atomic guard against concurrent overpayment, even on a standalone MongoDB.
  const updated = await SalaryMonth.findOneAndUpdate(
    {
      _id: month._id,
      voidedAt: null,
      $expr: {
        $lte: [
          { $add: ["$paidTotal", amount] },
          { $subtract: [{ $subtract: ["$salary", "$advance"] }, "$debit"] },
        ],
      },
    },
    {
      $inc: { paidTotal: amount },
      $set: { updatedBy: req.user._id },
    },
    { returnDocument: "after" }
  );

  if (!updated) {
    const fresh = await SalaryMonth.findById(month._id);
    const freshRemaining = fresh
      ? Math.max(0, salaryNet(fresh.salary, fresh.advance, fresh.debit) - round(fresh.paidTotal))
      : 0;
    throw new AppError(
      `Payment exceeds the remaining balance of PKR ${freshRemaining.toLocaleString("en-PK")}.`,
      422
    );
  }

  let payment;
  try {
    payment = await SalaryPayment.create({
      staffId: month.staffId,
      salaryMonthId: month._id,
      amount,
      date: payload.date ? toStoredDate(payload.date) : new Date(),
      method: payload.method || month.method || "Bank",
      reference: payload.reference || "",
      note: payload.note || "",
      createdBy: req.user._id,
    });
  } catch (error) {
    await SalaryMonth.updateOne(
      { _id: month._id, $expr: { $gte: ["$paidTotal", amount] } },
      { $inc: { paidTotal: -amount } }
    );
    throw error;
  }

  await recordAudit({
    req,
    action: "create",
    entityType: "SalaryPayment",
    entityId: payment._id,
    before: { salaryMonth: salaryMonthDto(month) },
    after: salaryPaymentDto(payment),
  });

  return { payment, month: updated };
}

export async function listPayments(monthId, query = {}) {
  const month = await SalaryMonth.findById(monthId);
  if (!month) throw new AppError("Salary record not found.", 404);

  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.max(1, Number(query.limit) || 20);
  const filter = { salaryMonthId: month._id };
  if (!query.includeVoided) filter.voidedAt = null;

  const [items, total] = await Promise.all([
    SalaryPayment.find(filter)
      .sort({ date: -1, createdAt: -1 })
      .skip(skipFor(page, limit))
      .limit(limit),
    SalaryPayment.countDocuments(filter),
  ]);

  return {
    items: items.map(salaryPaymentDto),
    meta: paginationMeta(total, page, limit),
  };
}

export async function voidPayment(paymentId, reason, req) {
  const payment = await SalaryPayment.findOne({ _id: paymentId, voidedAt: null });
  if (!payment) throw new AppError("Salary payment not found.", 404);

  const before = salaryPaymentDto(payment);
  payment.voidedAt = new Date();
  payment.voidedBy = req.user._id;
  payment.voidReason = reason || "";
  await payment.save();

  const updated = await SalaryMonth.findOneAndUpdate(
    {
      _id: payment.salaryMonthId,
      $expr: { $gte: ["$paidTotal", payment.amount] },
    },
    { $inc: { paidTotal: -payment.amount }, $set: { updatedBy: req.user._id } },
    { returnDocument: "after" }
  );

  if (!updated) {
    payment.voidedAt = null;
    payment.voidedBy = null;
    payment.voidReason = "";
    await payment.save();
    throw new AppError("The salary ledger is out of sync. No changes were made.", 409);
  }

  await recordAudit({
    req,
    action: "void",
    entityType: "SalaryPayment",
    entityId: payment._id,
    before,
    after: salaryPaymentDto(payment),
    meta: { reason: reason || "", salaryMonthId: String(payment.salaryMonthId) },
  });

  return true;
}

export async function getHistory(staffId) {
  await findStaff(staffId);
  const months = await SalaryMonth.find({ staffId, voidedAt: null }).sort({ date: -1 });
  const monthIds = months.map((month) => month._id);
  const payments = await SalaryPayment.find({
    salaryMonthId: { $in: monthIds },
    voidedAt: null,
  }).sort({ date: -1 });

  const monthByKey = new Map(months.map((month) => [String(month._id), month]));
  const events = [];

  for (const month of months) {
    const key = monthLabel(month.monthKey);
    events.push({
      id: `salary-${month._id}`,
      type: "salary",
      date: month.date,
      amount: round(month.salary),
      label: "Salary record created",
      description: month.description || "Monthly Salary",
      monthKey: month.monthKey,
      period: key,
    });
    if (round(month.advance) > 0) {
      events.push({
        id: `advance-${month._id}`,
        type: "advance",
        date: month.date,
        amount: round(month.advance),
        label: "Advance added",
        description: "",
        monthKey: month.monthKey,
        period: key,
      });
    }
    if (round(month.debit) > 0) {
      events.push({
        id: `debit-${month._id}`,
        type: "debit",
        date: month.date,
        amount: round(month.debit),
        label: "Debit / deduction",
        description: "",
        monthKey: month.monthKey,
        period: key,
        isDebit: true,
      });
    }
  }

  for (const payment of payments) {
    const month = monthByKey.get(String(payment.salaryMonthId));
    events.push({
      id: `payment-${payment._id}`,
      type: "payment",
      date: payment.date,
      amount: round(payment.amount),
      label: "Salary payment",
      description: payment.reference || payment.note || "",
      monthKey: month?.monthKey || "",
      period: month ? monthLabel(month.monthKey) : "",
      method: payment.method || "Bank",
    });
  }

  events.sort((left, right) => {
    const diff = new Date(right.date).getTime() - new Date(left.date).getTime();
    return diff || String(right.id).localeCompare(String(left.id));
  });

  return events;
}

export async function exportSalaryCsv(staffId) {
  const staff = await findStaff(staffId);
  const months = await SalaryMonth.find({ staffId, voidedAt: null }).sort({
    monthKey: -1,
  });
  const rows = months.map((month) => {
    const row = salaryMonthDto(month);
    return [
      staff.name,
      staff.role,
      monthLabel(row.monthKey),
      row.date ? new Date(row.date).toISOString().slice(0, 10) : "",
      row.salary,
      row.description,
      row.advance,
      row.debit,
      row.net,
      row.amountPaid,
      row.remaining,
    ];
  });

  const headers = [
    "Driver",
    "Role",
    "Salary Month",
    "Date",
    "Monthly Salary",
    "Description",
    "Advance",
    "Debit Amount",
    "Net Payment",
    "Amount Paid",
    "Remaining Balance",
  ];

  return {
    filename: `geo-shalmani-${slugify(staff.name, "staff")}-salary-account.csv`,
    csv: toCsv(headers, rows),
  };
}

export const salaryService = {
  getAccount,
  listMonths,
  createMonth,
  updateMonth,
  voidMonth,
  createPayment,
  listPayments,
  voidPayment,
  getHistory,
  exportSalaryCsv,
  salaryMonthDto,
  salaryPaymentDto,
};
