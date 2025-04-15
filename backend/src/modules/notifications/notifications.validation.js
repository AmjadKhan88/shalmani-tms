import { z } from "zod";
import { emailSchema, monthKeySchema, objectIdSchema } from "../../utils/validation.js";

export const salaryStatementSchema = z.object({
  staffId: objectIdSchema,
  email: emailSchema,
  monthKey: monthKeySchema.optional(),
});

export const paymentReminderSchema = z.object({
  pendingPaymentId: objectIdSchema,
  email: emailSchema,
});

export const paymentReceiptSchema = z.object({
  receiptId: objectIdSchema,
  email: emailSchema,
});

export const testEmailSchema = z.object({
  email: emailSchema,
});
