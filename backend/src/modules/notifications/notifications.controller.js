import { asyncHandler } from "../../middleware/async.js";
import { sendSuccess } from "../../utils/apiResponse.js";
import { notificationService } from "./notifications.service.js";
import { sendTestEmail } from "./notifications.email.js";

export const salaryStatement = asyncHandler(async (req, res) => {
  const result = await notificationService.sendSalaryStatement({
    staffId: req.body.staffId,
    monthKey: req.body.monthKey,
    to: req.body.email,
  });
  return sendSuccess(res, {
    message:
      result.status === "sent"
        ? "Salary statement email sent."
        : "Salary statement email could not be sent. The failure was logged.",
    data: result,
    status: 200,
  });
});

export const paymentReminder = asyncHandler(async (req, res) => {
  const result = await notificationService.sendPaymentReminder({
    pendingPaymentId: req.body.pendingPaymentId,
    to: req.body.email,
  });
  return sendSuccess(res, {
    message:
      result.status === "sent"
        ? "Payment reminder email sent."
        : "Payment reminder could not be sent. The failure was logged.",
    data: result,
  });
});

export const paymentReceipt = asyncHandler(async (req, res) => {
  const result = await notificationService.sendPaymentReceipt({
    receiptId: req.body.receiptId,
    to: req.body.email,
  });
  return sendSuccess(res, {
    message:
      result.status === "sent"
        ? "Payment receipt email sent."
        : "Payment receipt could not be sent. The failure was logged.",
    data: result,
  });
});

export const testEmail = asyncHandler(async (req, res) => {
  const result = await sendTestEmail({ to: req.body.email });
  return sendSuccess(res, {
    message:
      result.status === "sent"
        ? "Test email sent."
        : "Test email could not be sent. The failure was logged.",
    data: result,
  });
});
