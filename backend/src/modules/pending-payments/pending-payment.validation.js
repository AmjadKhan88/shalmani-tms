import { z } from "zod";
import {
  booleanSchema,
  emptyToUndefined,
  optionalDateSchema,
  paginationSchema,
  positiveMoneySchema,
} from "../../utils/validation.js";

export const createPendingPaymentSchema = z.object({
  vehicleNumber: z.string().trim().min(1).max(40),
  pageNo: z.coerce.number().int().min(0).optional(),
  customerName: z.string().trim().min(2).max(120),
  contact: z.preprocess(emptyToUndefined, z.string().trim().max(40).optional()),
  totalAmount: positiveMoneySchema,
  dueDate: optionalDateSchema,
  note: z.preprocess(emptyToUndefined, z.string().trim().max(500).optional()),
});

export const updatePendingPaymentSchema = createPendingPaymentSchema
  .partial()
  .refine((value) => Object.keys(value).length > 0, {
    message: "Provide at least one field to update.",
  });

export const createPendingReceiptSchema = z.object({
  amount: positiveMoneySchema,
  date: optionalDateSchema,
  method: z.enum(["Cash", "Bank"]).optional(),
  reference: z.preprocess(emptyToUndefined, z.string().trim().max(120).optional()),
  note: z.preprocess(emptyToUndefined, z.string().trim().max(500).optional()),
});

export const pendingListQuerySchema = paginationSchema.extend({
  status: z.enum(["pending", "partial", "paid"]).optional(),
  overdue: booleanSchema,
});

export const pendingReceiptListQuerySchema = paginationSchema.extend({
  includeVoided: booleanSchema,
});

export const pendingSummaryQuerySchema = z.object({});
