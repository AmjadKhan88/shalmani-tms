import { emailService } from "./notifications.email.js";
import * as salaryService from "../salaries/salary.service.js";
import * as pendingService from "../pending-payments/pending-payment.service.js";
import { salaryStatementTemplate, paymentReminderTemplate, paymentReceiptTemplate } from "../../templates/email.templates.js";
import { AppError } from "../../utils/AppError.js";

export async function sendSalaryStatement({ staffId, monthKey, to }) {
  if (!to) throw new AppError("A recipient email is required.", 400);
  const account = await salaryService.getAccount(staffId, monthKey);
  const template = salaryStatementTemplate({
    driver: account.driver,
    current: account.current,
    records: account.records,
    totals: account.totals,
    monthKey: account.monthKey,
  });
  return emailService.sendTemplatedEmail({
    to,
    template,
    templateName: "salary-statement",
    relatedType: "SalaryMonth",
    relatedId: account.current.id || null,
  });
}

export async function sendPaymentReminder({ pendingPaymentId, to }) {
  if (!to) throw new AppError("A recipient email is required.", 400);
  const payment = await pendingService.getPending(pendingPaymentId);
  const template = paymentReminderTemplate({ payment });
  return emailService.sendTemplatedEmail({
    to,
    template,
    templateName: "payment-reminder",
    relatedType: "PendingPayment",
    relatedId: payment.id,
  });
}

export async function sendPaymentReceipt({ receiptId, to }) {
  if (!to) throw new AppError("A recipient email is required.", 400);
  const receipt = await pendingService.getReceipt(receiptId);
  const payment = await pendingService.getPending(receipt.pendingPaymentId);
  const template = paymentReceiptTemplate({ payment, receipt });
  return emailService.sendTemplatedEmail({
    to,
    template,
    templateName: "payment-receipt",
    relatedType: "PendingPaymentReceipt",
    relatedId: receipt.id,
  });
}

export const notificationService = {
  sendSalaryStatement,
  sendPaymentReminder,
  sendPaymentReceipt,
};
