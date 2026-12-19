import fs from "node:fs/promises";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { env } from "../src/config/env.js";
import { connectDB, disconnectDB } from "../src/config/db.js";
import { hashPassword } from "../src/utils/password.js";
import { addMonths, monthKeyFromDate } from "../src/utils/month.js";
import { derivePendingStatus } from "../src/utils/finance.js";
import { User } from "../src/modules/auth/user.model.js";
import { Staff } from "../src/modules/staff/staff.model.js";
import { SalaryMonth } from "../src/modules/salaries/salary-month.model.js";
import { SalaryPayment } from "../src/modules/salaries/salary-payment.model.js";
import { BankAccount } from "../src/modules/bank-accounts/bank-account.model.js";
import { BankTransaction } from "../src/modules/bank-accounts/bank-transaction.model.js";
import { PendingPayment } from "../src/modules/pending-payments/pending-payment.model.js";
import { PendingPaymentReceipt } from "../src/modules/pending-payments/pending-payment-receipt.model.js";
import { SparePart } from "../src/modules/spare-parts/spare-part.model.js";
import { OwnVehicleSaving } from "../src/modules/own-vehicles/own-vehicle-saving.model.js";
import { DieselPurchase } from "../src/modules/diesel/diesel-purchase.model.js";
import { Investment } from "../src/modules/investments/investment.model.js";
import { AuditLog } from "../src/utils/audit.model.js";
import { EmailLog } from "../src/utils/email-log.model.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const dataPath = path.resolve(here, "../../ui-desgins/assets/js/data.js");
const force = process.argv.includes("--force");

if (env.isProd && !force) {
  console.error("Refusing to seed in production without --force.");
  process.exit(1);
}

function dateAt(value) {
  if (!value) return null;
  return new Date(`${String(value).slice(0, 10)}T12:00:00.000Z`);
}

function round(value) {
  return Math.max(0, Math.round(Number(value) || 0));
}

function earnedSalary(driver) {
  const salary = round(driver.salary);
  const days = Math.min(30, Math.max(0, Number(driver.days) || 0));
  return days >= 30 ? salary : Math.round((salary * days) / 30);
}

function monthlySavingsDocs(vehicleNo, year, total, adminId) {
  const base = Math.floor(round(total) / 12);
  const remainder = round(total) - base * 12;
  return Array.from({ length: 12 }, (_, index) => ({
    vehicleNo,
    year,
    month: index + 1,
    amount: base + (index === 11 ? remainder : 0),
    createdBy: adminId,
    updatedBy: adminId,
  })).filter((record) => record.amount > 0);
}

async function loadUiData() {
  const code = await fs.readFile(dataPath, "utf8");
  const sandbox = { window: {} };
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox, { filename: dataPath });
  if (!sandbox.window.TMS_DATA) {
    throw new Error(`Could not read TMS_DATA from ${dataPath}`);
  }
  return sandbox.window.TMS_DATA;
}

async function seed() {
  console.info("[seed] connecting to", env.MONGODB_URI.replace(/\/\/.*@/, "//***@"));
  await connectDB();
  const data = await loadUiData();

  console.info("[seed] clearing demo collections...");
  await Promise.all([
    Staff.deleteMany({}),
    SalaryMonth.deleteMany({}),
    SalaryPayment.deleteMany({}),
    BankAccount.deleteMany({}),
    BankTransaction.deleteMany({}),
    PendingPayment.deleteMany({}),
    PendingPaymentReceipt.deleteMany({}),
    SparePart.deleteMany({}),
    OwnVehicleSaving.deleteMany({}),
    DieselPurchase.deleteMany({}),
    Investment.deleteMany({}),
    AuditLog.deleteMany({}),
    EmailLog.deleteMany({}),
  ]);

  await Promise.all([
    User.init(),
    Staff.init(),
    SalaryMonth.init(),
    SalaryPayment.init(),
    BankAccount.init(),
    BankTransaction.init(),
    PendingPayment.init(),
    PendingPaymentReceipt.init(),
    SparePart.init(),
    OwnVehicleSaving.init(),
    DieselPurchase.init(),
    Investment.init(),
    AuditLog.init(),
    EmailLog.init(),
  ]);

  const adminEmail = (env.ADMIN_EMAIL || "admin@geoshalmani.com").toLowerCase();
  const seedPassword = env.SEED_ADMIN_PASSWORD || env.ADMIN_PASSWORD || "ChangeMe123!";
  let admin = await User.findOne({ email: adminEmail });
  let adminCreated = false;
  if (!admin) {
    admin = await User.create({
      name: "Admin",
      email: adminEmail,
      passwordHash: await hashPassword(seedPassword),
      role: "admin",
      isActive: true,
      tokenVersion: 0,
    });
    adminCreated = true;
  } else {
    admin.name = admin.name || "Admin";
    admin.role = "admin";
    admin.isActive = true;
    await admin.save({ validateBeforeSave: false });
  }

  const currentMonth = monthKeyFromDate(new Date(`${data.company.reviewDate}T12:00:00Z`));
  const previousMonth = addMonths(currentMonth, -1);
  const beforePreviousMonth = addMonths(currentMonth, -2);

  console.info("[seed] staff...");
  const staffDocs = data.drivers.map((driver) => ({
    name: driver.name,
    role: driver.role,
    salary: round(driver.salary),
    daysWorked: Number(driver.days),
    deduction: round(driver.deduction),
    status: driver.stopped ? "stopped" : "active",
    stopped: Boolean(driver.stopped),
    note: driver.note || "",
    isActive: true,
  }));
  const staffList = await Staff.insertMany(staffDocs, { ordered: true });
  const staffByUiId = new Map(data.drivers.map((driver, index) => [driver.id, staffList[index]]));

  console.info("[seed] salary ledger...");
  const monthDocs = [];
  const paymentDocs = [];

  data.drivers.forEach((driver, index) => {
    const staff = staffByUiId.get(driver.id);
    const earned = earnedSalary(driver);
    const monthlySalary = round(driver.salary);

    if (earned > 0) {
      const advance = round(driver.advancePaid);
      const debit = round(driver.deduction);
      const paid = round(driver.salaryPaid);
      monthDocs.push({
        staffId: staff._id,
        monthKey: currentMonth,
        date: dateAt(`${currentMonth}-01`),
        salary: earned,
        description: "Monthly Salary",
        advance,
        debit,
        paidTotal: paid,
        note: driver.note || "",
        method: index % 4 === 0 ? "Cash" : "Bank",
        createdBy: admin._id,
      });

      let allocated = 0;
      for (const payment of data.salaryPayments.filter(
        (item) => item.driverId === driver.id && item.type !== "advance"
      )) {
        const amount = round(payment.amount);
        allocated += amount;
        paymentDocs.push({
          staffId: staff._id,
          monthKey: currentMonth,
          amount,
          date: dateAt(payment.date),
          method: payment.method || "Bank",
          reference: payment.description || "Salary payment",
          note: "",
          createdBy: admin._id,
        });
      }
      if (paid > allocated) {
        paymentDocs.push({
          staffId: staff._id,
          monthKey: currentMonth,
          amount: paid - allocated,
          date: dateAt(`${currentMonth}-25`),
          method: "Bank",
          reference: "Balance payment",
          note: "",
          createdBy: admin._id,
        });
      }
    }

    if (monthlySalary <= 0) return;

    const prior = [
      { monthKey: previousMonth, index: 1 },
      { monthKey: beforePreviousMonth, index: 2 },
    ];

    for (const item of prior) {
      let advance;
      let debit;
      let paid;

      if (item.index === 1) {
        if (driver.id === "d07") {
          advance = 10000;
          debit = 0;
          paid = 30000;
        } else {
          advance = index % 4 === 0 ? 10000 : index % 4 === 1 ? 5000 : 0;
          debit = index % 5 === 0 ? 5000 : index % 5 === 2 ? 2000 : 0;
          const net = Math.max(0, monthlySalary - advance - debit);
          paid = index % 3 === 0 ? Math.max(0, net - 15000) : net;
          if (index % 7 === 4) paid = Math.max(0, net - 5000);
        }
      } else {
        advance = index % 6 === 1 ? 5000 : 0;
        debit = 0;
        paid = Math.max(0, monthlySalary - advance);
      }

      monthDocs.push({
        staffId: staff._id,
        monthKey: item.monthKey,
        date: dateAt(`${item.monthKey}-01`),
        salary: monthlySalary,
        description: "Monthly Salary",
        advance,
        debit,
        paidTotal: paid,
        note: "Previous month",
        method: item.index === 1 && index % 4 === 0 ? "Cash" : "Bank",
        createdBy: admin._id,
      });

      if (paid > 0) {
        paymentDocs.push({
          staffId: staff._id,
          monthKey: item.monthKey,
          amount: paid,
          date: dateAt(`${item.monthKey}-25`),
          method: "Bank",
          reference: `Salary payment ${item.monthKey}`,
          note: "",
          createdBy: admin._id,
        });
      }
    }
  });

  const months = await SalaryMonth.insertMany(monthDocs, { ordered: true });
  const monthByStaffAndKey = new Map(
    months.map((month) => [`${month.staffId}:${month.monthKey}`, month])
  );
  const staffById = new Map(staffList.map((staff) => [String(staff._id), staff]));

  await SalaryPayment.insertMany(
    paymentDocs.map((payment) => {
      const staff = staffById.get(String(payment.staffId));
      const month = monthByStaffAndKey.get(`${payment.staffId}:${payment.monthKey}`);
      return {
        staffId: staff._id,
        salaryMonthId: month._id,
        amount: payment.amount,
        date: payment.date,
        method: payment.method,
        reference: payment.reference,
        note: payment.note,
        createdBy: admin._id,
      };
    }),
    { ordered: true }
  );

  console.info("[seed] bank accounts and transactions...");
  const bankDocs = data.bankAccounts.map((account) => ({
    name: account.name,
    short: account.short,
    accountTitle: account.title,
    accountNumber: account.number,
    type: account.type,
    openingBalance: round(account.opening),
    tone: account.tone,
    isActive: true,
  }));
  const banks = await BankAccount.insertMany(bankDocs, { ordered: true });
  const bankByUiId = new Map(data.bankAccounts.map((account, index) => [account.id, banks[index]]));

  await BankTransaction.insertMany(
    data.bankTransactions.map((transaction) => ({
      accountId: bankByUiId.get(transaction.accountId)._id,
      date: dateAt(transaction.date),
      type: transaction.type,
      name: transaction.name,
      description: transaction.description || "",
      amount: round(transaction.amount),
      reference: transaction.id,
      createdBy: admin._id,
    })),
    { ordered: true }
  );

  console.info("[seed] pending payments...");
  const pendingDocs = data.pendingPayments.map((payment) => {
    const totalAmount = round(payment.total);
    const receivedTotal = round(payment.received);
    return {
      vehicleNumber: payment.vehicle,
      pageNo: payment.page ?? null,
      customerName: payment.customer,
      contact: payment.contact || "",
      totalAmount,
      receivedTotal,
      status: derivePendingStatus(totalAmount, receivedTotal),
      dueDate: dateAt(payment.dueDate),
      note: "",
      createdBy: admin._id,
    };
  });
  const pendingList = await PendingPayment.insertMany(pendingDocs, { ordered: true });

  const receiptDocs = [];
  pendingList.forEach((payment, index) => {
    if (Number(payment.receivedTotal) > 0) {
      receiptDocs.push({
        pendingPaymentId: payment._id,
        amount: Number(payment.receivedTotal),
        date: dateAt(data.pendingPayments[index].dueDate || data.company.reviewDate),
        method: "Bank",
        reference: "Opening receipt",
        note: "Seeded from the client workbook",
        createdBy: admin._id,
      });
    }
  });
  if (receiptDocs.length) {
    await PendingPaymentReceipt.insertMany(receiptDocs, { ordered: true });
  }

  console.info("[seed] spare parts...");
  await SparePart.insertMany(
    data.spareParts.map((part) => ({
      date: dateAt(part.date),
      item: part.item,
      description: part.description || "",
      qty: round(part.qty),
      unitPrice: round(part.unitPrice),
      total: round(part.qty) * round(part.unitPrice),
      buyer: part.buyer || "",
      vehicle: part.vehicle,
      status: part.status,
      createdBy: admin._id,
    })),
    { ordered: true }
  );

  console.info("[seed] investments...");
  const bankByName = new Map(banks.map((bank) => [bank.name, bank]));
  await Investment.insertMany(
    data.investments.map((investment) => ({
      date: dateAt(investment.date),
      title: investment.title,
      description: investment.description || "",
      category: investment.category,
      amount: round(investment.amount),
      method: investment.method || "Bank Transfer",
      bankAccountId: investment.account ? bankByName.get(investment.account)?._id || null : null,
      createdBy: admin._id,
    })),
    { ordered: true }
  );

  console.info("[seed] own vehicle savings...");
  const currentYear = Number(currentMonth.slice(0, 4));
  const ownVehicleSavings = [
    { vehicleNo: "TLL-593", total: 7204842 },
    { vehicleNo: "TLQ-471", total: 6488885 },
    { vehicleNo: "TLQ-311", total: 12016750 },
    { vehicleNo: "TLU-882", total: 5673290 },
    { vehicleNo: "C-3372", total: 4797013 },
    { vehicleNo: "TAG-593", total: 3625492 },
    { vehicleNo: "TAK-293", total: 2400135 },
    { vehicleNo: "TLG-519", total: 6988520 },
    { vehicleNo: "JU-4773", total: 10659660 },
    { vehicleNo: "TLG-265", total: 3853185 },
    { vehicleNo: "TLA-077", total: 309430 },
  ];
  const ownVehicleDocs = ownVehicleSavings.flatMap((vehicle) =>
    monthlySavingsDocs(vehicle.vehicleNo, currentYear, vehicle.total, admin._id)
  );
  await OwnVehicleSaving.insertMany(ownVehicleDocs, { ordered: true });

  console.info("[seed] diesel purchases and pump payments...");
  const dieselPurchases = await DieselPurchase.create([
    {
      date: dateAt(`${currentMonth}-01`),
      vehicleNo: "TR-001",
      pumpName: "PSO Pump DHA",
      quantity: 200,
      ratePerLitre: 250,
      comments: "Diesel on credit.",
      payments: [],
      createdBy: admin._id,
      updatedBy: admin._id,
    },
    {
      date: dateAt(`${currentMonth}-05`),
      vehicleNo: "TR-002",
      pumpName: "Shell Pump",
      quantity: 150,
      ratePerLitre: 255,
      comments: "Paid 30k, remaining 8.25k",
      payments: [
        {
          date: dateAt(`${currentMonth}-06`),
          amount: 30000,
          method: "Bank",
          note: "Part payment",
          createdBy: admin._id,
        },
      ],
      createdBy: admin._id,
      updatedBy: admin._id,
    },
    {
      date: dateAt(`${currentMonth}-10`),
      vehicleNo: "TR-003",
      pumpName: "Total Parco",
      quantity: 100,
      ratePerLitre: 260,
      comments: "Full payment received",
      payments: [
        {
          date: dateAt(`${currentMonth}-10`),
          amount: 26000,
          method: "Cash",
          note: "Full payment",
          createdBy: admin._id,
        },
      ],
      createdBy: admin._id,
      updatedBy: admin._id,
    },
  ]);

  await AuditLog.create({
    actorId: admin._id,
    action: "seed",
    entityType: "System",
    entityId: null,
    before: null,
    after: {
      staff: staffList.length,
      salaryMonths: months.length,
      payments: paymentDocs.length,
      bankAccounts: banks.length,
      bankTransactions: data.bankTransactions.length,
      pendingPayments: pendingList.length,
      spareParts: data.spareParts.length,
      investments: data.investments.length,
      ownVehicleSavings: ownVehicleDocs.length,
      dieselPurchases: dieselPurchases.length,
    },
    meta: { source: "ui-desgins/assets/js/data.js", currentMonth },
  });

  console.info(
    `[seed] done. staff=${staffList.length}, salaryMonths=${months.length}, payments=${paymentDocs.length}, pending=${pendingList.length}, ownVehicles=${ownVehicleDocs.length}, diesel=${dieselPurchases.length}`
  );
  console.info(`[seed] admin: ${adminEmail}`);
  if (adminCreated) {
    console.info(
      "[seed] admin password came from SEED_ADMIN_PASSWORD / ADMIN_PASSWORD or the development default."
    );
  }
}

seed()
  .then(async () => {
    await disconnectDB();
    process.exit(0);
  })
  .catch(async (error) => {
    console.error("[seed] failed:", error);
    await disconnectDB().catch(() => {});
    process.exit(1);
  });
