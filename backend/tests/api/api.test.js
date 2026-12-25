import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import request from "supertest";

process.env.NODE_ENV = "test";
process.env.MONGODB_URI =
  process.env.MONGODB_URI_TEST || "mongodb://127.0.0.1:27017/geo_shalmani_tms_test";
process.env.JWT_SECRET =
  process.env.JWT_SECRET || "test-only-jwt-secret-with-at-least-32-characters";
process.env.JWT_REFRESH_SECRET =
  process.env.JWT_REFRESH_SECRET || "test-only-refresh-secret-with-at-least-32-characters";
process.env.CLIENT_ORIGIN = "http://localhost:5000";

const { default: app } = await import("../../src/app.js");
const { connectDB, disconnectDB } = await import("../../src/config/db.js");
const { hashPassword } = await import("../../src/utils/password.js");
const { User } = await import("../../src/modules/auth/user.model.js");
const { Staff } = await import("../../src/modules/staff/staff.model.js");
const { SalaryMonth } = await import("../../src/modules/salaries/salary-month.model.js");
const { SalaryPayment } = await import("../../src/modules/salaries/salary-payment.model.js");
const { BankAccount } = await import("../../src/modules/bank-accounts/bank-account.model.js");
const { BankTransaction } = await import("../../src/modules/bank-accounts/bank-transaction.model.js");
const { PendingPayment } = await import("../../src/modules/pending-payments/pending-payment.model.js");
const { PendingPaymentReceipt } = await import("../../src/modules/pending-payments/pending-payment-receipt.model.js");
const { SparePart } = await import("../../src/modules/spare-parts/spare-part.model.js");
const { OwnVehicleSaving } = await import("../../src/modules/own-vehicles/own-vehicle-saving.model.js");
const { DieselPurchase } = await import("../../src/modules/diesel/diesel-purchase.model.js");
const { Investment } = await import("../../src/modules/investments/investment.model.js");
const { AuditLog } = await import("../../src/utils/audit.model.js");
const { EmailLog } = await import("../../src/utils/email-log.model.js");

const ADMIN_EMAIL = "admin@test.local";
const ADMIN_PASSWORD = "AdminPass123";

let agent;
let staffId;
let salaryMonthId;
let salaryPaymentId;
let bankAccountId;
let pendingPaymentId;
let pendingReceiptId;

before(async () => {
  await connectDB();
  await Promise.all([
    User.deleteMany({}),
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
  await User.create({
    name: "Test Admin",
    email: ADMIN_EMAIL,
    passwordHash: await hashPassword(ADMIN_PASSWORD),
    role: "admin",
  });
  agent = request.agent(app);
});

after(async () => {
  if (mongoose.connection.readyState === 1 && mongoose.connection.db) {
    await mongoose.connection.db.dropDatabase();
  }
  await disconnectDB();
});

test("health endpoint reports the database", async () => {
  const response = await request(app).get("/health").expect(200);
  assert.equal(response.body.success, true);
  assert.equal(response.body.data.status, "ok");
});

test("auth rejects bad credentials and protects routes", async () => {
  await request(app)
    .post("/api/v1/auth/login")
    .send({ email: ADMIN_EMAIL, password: "wrong-password" })
    .expect(401);

  await request(app).get("/api/v1/staff").expect(401);

  const login = await agent
    .post("/api/v1/auth/login")
    .send({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD })
    .expect(200);
  assert.equal(login.body.data.user.email, ADMIN_EMAIL);
  const cookies = login.headers["set-cookie"].join(";");
  assert.match(cookies, /accessToken=/);
  assert.match(cookies, /refreshToken=/);

  const me = await agent.get("/api/v1/auth/me").expect(200);
  assert.equal(me.body.data.user.role, "admin");
});

test("refresh rotates cookies", async () => {
  const response = await agent.post("/api/v1/auth/refresh").expect(200);
  assert.equal(response.body.success, true);
  assert.match(response.headers["set-cookie"].join(";"), /accessToken=/);
});

test("staff can be created and listed", async () => {
  const created = await agent
    .post("/api/v1/staff")
    .send({
      name: "Abd. Raheem",
      role: "Driver",
      salary: 50000,
      daysWorked: 30,
      deduction: 0,
      phone: "0300-1234567",
      cnic: "1234567890123",
      joiningDate: "2026-01-10",
    })
    .expect(201);

  staffId = created.body.data.id;
  assert.ok(staffId);
  assert.equal(created.body.data.effectiveSalary, 50000);
  assert.equal(created.body.data.cnic, "1234567890123");

  const list = await agent.get("/api/v1/staff?limit=100").expect(200);
  assert.equal(list.body.meta.total, 1);
  assert.equal(list.body.data[0].name, "Abd. Raheem");
});

test("salary month uniqueness and overpayments are allowed as negative balance", async () => {
  const month = await agent
    .post(`/api/v1/staff/${staffId}/salary-months`)
    .send({ monthKey: "2026-12", salary: 50000, advance: 0, debit: 0 })
    .expect(201);

  salaryMonthId = month.body.data.id;
  assert.equal(month.body.data.net, 50000);
  assert.equal(month.body.data.remaining, 50000);

  await agent
    .post(`/api/v1/staff/${staffId}/salary-months`)
    .send({ monthKey: "2026-12", salary: 50000 })
    .expect(409);

  const payment = await agent
    .post(`/api/v1/salary-months/${salaryMonthId}/payments`)
    .send({ amount: 30000, method: "Bank", date: "2026-12-15" })
    .expect(201);

  salaryPaymentId = payment.body.data.payment.id;
  assert.equal(payment.body.data.month.amountPaid, 30000);
  assert.equal(payment.body.data.month.remaining, 20000);

  const overpayment = await agent
    .post(`/api/v1/salary-months/${salaryMonthId}/payments`)
    .send({ amount: 25000 })
    .expect(201);

  assert.equal(overpayment.body.data.month.amountPaid, 55000);
  assert.equal(overpayment.body.data.month.remaining, -5000);

  let account = await agent
    .get(`/api/v1/staff/${staffId}/account?month=2026-12`)
    .expect(200);
  assert.equal(account.body.data.current.amountPaid, 55000);
  assert.equal(account.body.data.current.paid, 55000);
  assert.equal(account.body.data.current.remaining, -5000);
  assert.equal(account.body.data.totals.paid, 55000);

  await agent
    .delete(`/api/v1/salary-payments/${overpayment.body.data.payment.id}`)
    .send({ reason: "remove overpayment" })
    .expect(200);

  account = await agent
    .get(`/api/v1/staff/${staffId}/account?month=2026-12`)
    .expect(200);
  assert.equal(account.body.data.current.amountPaid, 30000);
  assert.equal(account.body.data.current.paid, 30000);
  assert.equal(account.body.data.current.remaining, 20000);
  assert.equal(account.body.data.totals.paid, 30000);

  const payments = await agent
    .get(`/api/v1/salary-months/${salaryMonthId}/payments`)
    .expect(200);
  assert.equal(payments.body.meta.total, 1);
});

test("payment void and month delete keep the ledger consistent", async () => {
  await agent
    .delete(`/api/v1/salary-payments/${salaryPaymentId}`)
    .send({ reason: "test void" })
    .expect(200);

  let account = await agent
    .get(`/api/v1/staff/${staffId}/account?month=2026-12`)
    .expect(200);
  assert.equal(account.body.data.current.amountPaid, 0);
  assert.equal(account.body.data.current.remaining, 50000);

  await agent.delete(`/api/v1/salary-months/${salaryMonthId}`).send({}).expect(200);

  const recreated = await agent
    .post(`/api/v1/staff/${staffId}/salary-months`)
    .send({ monthKey: "2026-12", salary: 50000 })
    .expect(201);
  salaryMonthId = recreated.body.data.id;

  const payment = await agent
    .post(`/api/v1/salary-months/${salaryMonthId}/payments`)
    .send({ amount: 10000 })
    .expect(201);
  salaryPaymentId = payment.body.data.payment.id;

  await agent.delete(`/api/v1/salary-months/${salaryMonthId}`).send({}).expect(409);
});

test("history and CSV export include ledger activity", async () => {
  const history = await agent.get(`/api/v1/staff/${staffId}/history`).expect(200);
  const types = new Set(history.body.data.map((event) => event.type));
  assert.ok(types.has("salary"));
  assert.ok(types.has("payment"));

  const csv = await agent
    .get(`/api/v1/exports/salary/${staffId}.csv`)
    .expect(200)
    .expect("Content-Type", /text\/csv/);
  assert.match(csv.text, /Abd\. Raheem/);
  assert.match(csv.text, /Remaining Balance/);
});

test("bank account balances are derived from transactions", async () => {
  const account = await agent
    .post("/api/v1/bank-accounts")
    .send({
      name: "MCB Test",
      short: "MCB",
      accountTitle: "GEO SHALMANI",
      accountNumber: "PK00TEST0001",
      type: "Current",
      openingBalance: 100000,
      tone: "bank-mcb",
    })
    .expect(201);

  bankAccountId = account.body.data.id;
  assert.equal(account.body.data.balance, 100000);

  await agent
    .post(`/api/v1/bank-accounts/${bankAccountId}/transactions`)
    .send({
      date: "2026-12-02",
      type: "received",
      name: "Abeel Traders",
      amount: 25000,
    })
    .expect(201);

  const sent = await agent
    .post(`/api/v1/bank-accounts/${bankAccountId}/transactions`)
    .send({
      date: "2026-12-03",
      type: "sent",
      name: "Bilal Oil Store",
      amount: 40000,
    })
    .expect(201);

  const detail = await agent.get(`/api/v1/bank-accounts/${bankAccountId}`).expect(200);
  assert.equal(detail.body.data.received, 25000);
  assert.equal(detail.body.data.sent, 40000);
  assert.equal(detail.body.data.balance, 85000);

  const summary = await agent
    .get("/api/v1/bank-accounts/summary?month=2026-12")
    .expect(200);
  const row = summary.body.data.accounts.find((item) => item.id === bankAccountId);
  assert.equal(row.closing, 85000);

  await agent
    .delete(`/api/v1/bank-accounts/transactions/${sent.body.data.id}`)
    .send({ reason: "test void" })
    .expect(200);

  const afterVoid = await agent.get(`/api/v1/bank-accounts/${bankAccountId}`).expect(200);
  assert.equal(afterVoid.body.data.balance, 125000);
});

test("receivables accept partial receipts and block overpayment", async () => {
  const created = await agent
    .post("/api/v1/pending-payments")
    .send({
      vehicleNumber: "TLQ-855",
      customerName: "Khalid",
      contact: "0304-6229184",
      totalAmount: 100000,
      dueDate: "2026-11-28",
    })
    .expect(201);

  pendingPaymentId = created.body.data.id;
  assert.equal(created.body.data.status, "pending");

  const receipt = await agent
    .post(`/api/v1/pending-payments/${pendingPaymentId}/receipts`)
    .send({ amount: 40000, method: "Bank", date: "2026-12-05" })
    .expect(201);

  pendingReceiptId = receipt.body.data.receipt.id;
  assert.equal(receipt.body.data.payment.status, "partial");
  assert.equal(receipt.body.data.payment.receivedTotal, 40000);

  await agent
    .post(`/api/v1/pending-payments/${pendingPaymentId}/receipts`)
    .send({ amount: 70000 })
    .expect(422);

  const list = await agent
    .get("/api/v1/pending-payments?status=partial")
    .expect(200);
  assert.equal(list.body.meta.total, 1);
  assert.equal(list.body.meta.totals.pending, 60000);

  await agent
    .delete(`/api/v1/pending-payments/receipts/${pendingReceiptId}`)
    .send({ reason: "test void" })
    .expect(200);

  const afterVoid = await agent
    .get(`/api/v1/pending-payments/${pendingPaymentId}`)
    .expect(200);
  assert.equal(afterVoid.body.data.receivedTotal, 0);
  assert.equal(afterVoid.body.data.status, "pending");
});

test("spare parts compute totals and summary", async () => {
  const part = await agent
    .post("/api/v1/spare-parts")
    .send({
      date: "2026-12-11",
      item: "Engine Oil",
      qty: 5,
      unitPrice: 2000,
      buyer: "Ali Raza",
      vehicle: "LEO-1234",
      status: "Pending",
    })
    .expect(201);

  assert.equal(part.body.data.total, 10000);

  const summary = await agent.get("/api/v1/spare-parts/summary?month=2026-12").expect(200);
  assert.equal(summary.body.data.total, 10000);
  assert.equal(summary.body.data.pendingAmount, 10000);

  await agent
    .patch(`/api/v1/spare-parts/${part.body.data.id}`)
    .send({ status: "Paid" })
    .expect(200);

  const afterPaid = await agent.get("/api/v1/spare-parts/summary?month=2026-12").expect(200);
  assert.equal(afterPaid.body.data.pendingAmount, 0);
  assert.equal(afterPaid.body.data.paidAmount, 10000);
});

test("investments validate the bank account and summarise categories", async () => {
  await agent
    .post("/api/v1/investments")
    .send({
      title: "Invalid account investment",
      category: "Vehicle Purchase",
      amount: 1000,
      bankAccountId: "64b7f8f8f8f8f8f8f8f8f8f8",
    })
    .expect(404);

  const investment = await agent
    .post("/api/v1/investments")
    .send({
      date: "2026-12-01",
      title: "TAG-593 vehicle purchase",
      category: "Vehicle Purchase",
      amount: 500000,
      method: "Bank Transfer",
      bankAccountId,
    })
    .expect(201);

  assert.equal(investment.body.data.amount, 500000);

  const summary = await agent
    .get("/api/v1/investments/summary?month=2026-12")
    .expect(200);
  assert.equal(summary.body.data.total, 500000);
  assert.equal(summary.body.data.vehicles, 500000);
  assert.equal(summary.body.data.bank, 500000);

  await agent.delete(`/api/v1/investments/${investment.body.data.id}`).send({}).expect(200);
  const afterVoid = await agent.get("/api/v1/investments/summary?month=2026-12").expect(200);
  assert.equal(afterVoid.body.data.total, 0);
});

test("own vehicle savings aggregate by year and can be edited", async () => {
  const created = await agent
    .post("/api/v1/own-vehicles")
    .send({
      vehicleNo: "lhr-1234",
      year: 2026,
      months: [
        { month: 1, amount: 10000 },
        { month: 2, amount: 15000 },
        { month: 12, amount: 5000 },
      ],
    })
    .expect(201);

  assert.equal(created.body.data.vehicleNo, "LHR-1234");
  assert.equal(created.body.data.totalSaving, 30000);
  assert.equal(created.body.data.months.length, 12);
  assert.equal(created.body.data.months[0].amount, 10000);
  assert.equal(created.body.data.months[2].amount, 0);

  await agent
    .post("/api/v1/own-vehicles")
    .send({
      vehicleNo: "LHR-1234",
      year: 2026,
      months: [{ month: 3, amount: 5000 }],
    })
    .expect(409);

  const list = await agent.get("/api/v1/own-vehicles?year=2026").expect(200);
  assert.equal(list.body.data.length, 1);
  assert.equal(list.body.data[0].vehicleNo, "LHR-1234");
  assert.equal(list.body.data[0].totalSaving, 30000);
  assert.equal(list.body.data[0].monthsRecorded, 3);

  const summary = await agent.get("/api/v1/own-vehicles/summary?year=2026").expect(200);
  assert.equal(summary.body.data.year, 2026);
  assert.equal(summary.body.data.totalVehicles, 1);
  assert.equal(summary.body.data.totalSaving, 30000);
  assert.equal(summary.body.data.monthCount, 3);

  const updated = await agent
    .patch("/api/v1/own-vehicles/LHR-1234/2026")
    .send({
      months: [
        { month: 1, amount: 12000 },
        { month: 2, amount: 0 },
        { month: 5, amount: 8000 },
      ],
    })
    .expect(200);
  assert.equal(updated.body.data.totalSaving, 20000);
  assert.equal(updated.body.data.months[1].amount, 0);
  assert.equal(updated.body.data.months[4].amount, 8000);
  assert.equal(updated.body.data.monthsRecorded, 2);

  await agent.delete("/api/v1/own-vehicles/LHR-1234/2026").expect(200);
  const afterDelete = await agent.get("/api/v1/own-vehicles?year=2026").expect(200);
  assert.equal(afterDelete.body.data.length, 0);
});

test("diesel purchases track payments and outstanding balances", async () => {
  const created = await agent
    .post("/api/v1/diesel")
    .send({
      date: "2026-12-01",
      vehicleNo: "TR-001",
      pumpName: "PSO Pump DHA",
      quantity: 200,
      ratePerLitre: 250,
      paidNow: 0,
      comments: "Diesel on credit.",
    })
    .expect(201);

  const purchaseId = created.body.data.id;
  assert.equal(created.body.data.totalAmount, 50000);
  assert.equal(created.body.data.paidAmount, 0);
  assert.equal(created.body.data.remainingBalance, 50000);
  assert.equal(created.body.data.status, "Pending");

  const paid = await agent
    .post(`/api/v1/diesel/${purchaseId}/payments`)
    .send({ amount: 30000, method: "Bank", date: "2026-12-05", note: "Part payment" })
    .expect(201);

  assert.equal(paid.body.data.status, "Partially Paid");
  assert.equal(paid.body.data.paidAmount, 30000);
  assert.equal(paid.body.data.remainingBalance, 20000);
  assert.equal(paid.body.data.payments.length, 1);

  await agent
    .post(`/api/v1/diesel/${purchaseId}/payments`)
    .send({ amount: 25000 })
    .expect(422);

  const summary = await agent
    .get("/api/v1/diesel/summary?startDate=2026-12-01&endDate=2026-12-01")
    .expect(200);
  assert.equal(summary.body.data.count, 1);
  assert.equal(summary.body.data.totalLitres, 200);
  assert.equal(summary.body.data.totalAmount, 50000);
  assert.equal(summary.body.data.paidAmount, 30000);
  assert.equal(summary.body.data.outstanding, 20000);
  assert.equal(summary.body.data.partialCount, 1);

  const list = await agent
    .get("/api/v1/diesel?vehicleNo=TR-001&pumpName=PSO%20Pump%20DHA")
    .expect(200);
  assert.equal(list.body.meta.total, 1);
  assert.equal(list.body.data[0].vehicleNo, "TR-001");

  const paymentId = paid.body.data.payments[0].id;
  const removed = await agent
    .delete(`/api/v1/diesel/${purchaseId}/payments/${paymentId}`)
    .expect(200);
  assert.equal(removed.body.data.status, "Pending");
  assert.equal(removed.body.data.paidAmount, 0);

  await agent.delete(`/api/v1/diesel/${purchaseId}`).expect(200);
  const afterDelete = await agent.get("/api/v1/diesel").expect(200);
  assert.equal(afterDelete.body.meta.total, 0);
});

test("dashboard aggregates the finance modules", async () => {
  const response = await agent.get("/api/v1/dashboard/summary").expect(200);
  const data = response.body.data;
  assert.equal(data.staff.active, 1);
  assert.equal(data.payroll.count, 1);
  assert.equal(data.receivables.total, 100000);
  assert.equal(data.banks.balance, 125000);
  assert.equal(data.investments.total, 0);
  assert.equal(data.monthlySavings.length, 12);

  const activity = await agent.get("/api/v1/dashboard/activity?limit=5").expect(200);
  assert.ok(activity.body.data.length > 0);
});

test("email failures are logged but do not break the request", async () => {
  const response = await agent
    .post("/api/v1/notifications/salary-statement")
    .send({ staffId, email: "admin@test.local", monthKey: "2026-12" });
  assert.equal(response.status, 200, JSON.stringify(response.body));
  assert.equal(response.body.data.status, "failed");
  const log = await EmailLog.findOne({ template: "salary-statement" }).lean();
  assert.ok(log);
  assert.equal(log.status, "failed");

  const newReceipt = await agent
    .post(`/api/v1/pending-payments/${pendingPaymentId}/receipts`)
    .send({ amount: 1000, method: "Cash" })
    .expect(201);
  const receiptResponse = await agent
    .post("/api/v1/notifications/payment-receipt")
    .send({ receiptId: newReceipt.body.data.receipt.id, email: "admin@test.local" })
    .expect(200);
  assert.equal(receiptResponse.body.data.status, "failed");
  const receiptLog = await EmailLog.findOne({ template: "payment-receipt" }).lean();
  assert.ok(receiptLog);
});

test("logout clears the session", async () => {
  await agent.post("/api/v1/auth/logout").expect(200);
  await agent.get("/api/v1/auth/me").expect(401);
});
