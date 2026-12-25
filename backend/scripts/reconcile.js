import { env } from "../src/config/env.js";
import { connectDB, disconnectDB } from "../src/config/db.js";
import { derivePendingStatus } from "../src/utils/finance.js";
import { User } from "../src/modules/auth/user.model.js";
import { SalaryMonth } from "../src/modules/salaries/salary-month.model.js";
import { SalaryPayment } from "../src/modules/salaries/salary-payment.model.js";
import { PendingPayment } from "../src/modules/pending-payments/pending-payment.model.js";
import { PendingPaymentReceipt } from "../src/modules/pending-payments/pending-payment-receipt.model.js";
import { AuditLog } from "../src/utils/audit.model.js";

const apply = process.argv.includes("--fix");
const here = "reconcile";

function round(value) {
  return Math.max(0, Math.round(Number(value) || 0));
}

async function audit(actor, action, entityType, entityId, before, after, meta) {
  if (!actor) return;
  await AuditLog.create({
    actorId: actor._id,
    action,
    entityType,
    entityId,
    before,
    after,
    meta,
    userAgent: "scripts/reconcile.js",
  });
}

async function reconcileSalary(actor) {
  const months = await SalaryMonth.find({ voidedAt: null }).select(
    "_id staffId monthKey paidTotal salary advance debit"
  );
  const ids = months.map((month) => month._id);
  const rows = ids.length
    ? await SalaryPayment.aggregate([
        { $match: { voidedAt: null, salaryMonthId: { $in: ids } } },
        { $group: { _id: "$salaryMonthId", total: { $sum: "$amount" } } },
      ])
    : [];
  const paidByMonth = new Map(rows.map((row) => [String(row._id), round(row.total)]));

  let mismatches = 0;
  let fixed = 0;
  for (const month of months) {
    const actual = paidByMonth.get(String(month._id)) || 0;
    const cached = round(month.paidTotal);
    if (actual === cached) continue;

    mismatches += 1;
    const net =
      Math.round(Number(month.salary) || 0) -
      Math.round(Number(month.advance) || 0) -
      Math.round(Number(month.debit) || 0);
    const overpaid = actual > net ? actual - net : 0;
    console.warn(
      `[reconcile] salary ${month.monthKey} ${month.staffId}: paidTotal=${cached}, payments=${actual}` +
        (overpaid > 0 ? ` (OVERPAID by ${overpaid})` : "")
    );

    if (apply) {
      const result = await SalaryMonth.updateOne(
        { _id: month._id, voidedAt: null, paidTotal: cached },
        { $set: { paidTotal: actual } }
      );
      if (result.modifiedCount) {
        fixed += 1;
        await audit(
          actor,
          "reconcile",
          "SalaryMonth",
          month._id,
          { paidTotal: cached },
          { paidTotal: actual },
          { source: "scripts/reconcile.js", monthKey: month.monthKey }
        );
      }
    }
  }

  return { checked: months.length, mismatches, fixed };
}

async function reconcileReceivables(actor) {
  const payments = await PendingPayment.find({ voidedAt: null }).select(
    "_id vehicleNumber totalAmount receivedTotal status"
  );
  const ids = payments.map((payment) => payment._id);
  const rows = ids.length
    ? await PendingPaymentReceipt.aggregate([
        { $match: { voidedAt: null, pendingPaymentId: { $in: ids } } },
        { $group: { _id: "$pendingPaymentId", total: { $sum: "$amount" } } },
      ])
    : [];
  const receivedByPayment = new Map(
    rows.map((row) => [String(row._id), round(row.total)])
  );

  let mismatches = 0;
  let fixed = 0;
  for (const payment of payments) {
    const actual = receivedByPayment.get(String(payment._id)) || 0;
    const cached = round(payment.receivedTotal);
    const actualStatus = derivePendingStatus(payment.totalAmount, actual);
    if (actual === cached && actualStatus === payment.status) continue;

    mismatches += 1;
    console.warn(
      `[reconcile] receivable ${payment.vehicleNumber} ${payment._id}: ` +
        `receivedTotal=${cached}, receipts=${actual}, status=${payment.status} -> ${actualStatus}`
    );

    if (apply) {
      const result = await PendingPayment.updateOne(
        {
          _id: payment._id,
          voidedAt: null,
          receivedTotal: cached,
          status: payment.status,
        },
        { $set: { receivedTotal: actual, status: actualStatus } }
      );
      if (result.modifiedCount) {
        fixed += 1;
        await audit(
          actor,
          "reconcile",
          "PendingPayment",
          payment._id,
          { receivedTotal: cached, status: payment.status },
          { receivedTotal: actual, status: actualStatus },
          { source: "scripts/reconcile.js", vehicleNumber: payment.vehicleNumber }
        );
      }
    }
  }

  return { checked: payments.length, mismatches, fixed };
}

async function main() {
  console.info(
    `[reconcile] ${apply ? "APPLY" : "DRY RUN"} against ${env.MONGODB_URI.replace(/\/\/.*@/, "//***@")}`
  );
  await connectDB();

  const actor = await User.findOne({ role: "admin", isActive: true }).sort({ createdAt: 1 });
  if (!actor) {
    console.warn("[reconcile] no active admin found; audit entries will be skipped.");
  }

  const salary = await reconcileSalary(actor);
  const receivables = await reconcileReceivables(actor);

  console.info(
    `[reconcile] salary months checked=${salary.checked} mismatches=${salary.mismatches} fixed=${salary.fixed}`
  );
  console.info(
    `[reconcile] receivables checked=${receivables.checked} mismatches=${receivables.mismatches} fixed=${receivables.fixed}`
  );

  const remaining = salary.mismatches + receivables.mismatches - salary.fixed - receivables.fixed;
  if (!apply && remaining > 0) {
    console.info("[reconcile] re-run with --fix to apply the corrections.");
    process.exitCode = 1;
  } else if (remaining > 0) {
    console.error("[reconcile] some mismatches could not be fixed; review the warnings above.");
    process.exitCode = 1;
  }
}

main()
  .then(async () => {
    await disconnectDB();
  })
  .catch(async (error) => {
    console.error(`[${here}] failed:`, error);
    await disconnectDB().catch(() => {});
    process.exitCode = 1;
  });
