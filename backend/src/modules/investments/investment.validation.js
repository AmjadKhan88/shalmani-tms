import { z } from "zod";
import {
  emptyToUndefined,
  monthKeySchema,
  objectIdSchema,
  optionalDateSchema,
  paginationSchema,
  positiveMoneySchema,
} from "../../utils/validation.js";

export const createInvestmentSchema = z.object({
  date: optionalDateSchema,
  title: z.string().trim().min(2).max(180),
  description: z.preprocess(emptyToUndefined, z.string().trim().max(400).optional()),
  category: z.string().trim().min(2).max(80),
  amount: positiveMoneySchema,
  method: z.enum(["Bank Transfer", "Cash", "Cheque"]).optional(),
  bankAccountId: z.preprocess(
    emptyToUndefined,
    objectIdSchema.optional()
  ),
  attachmentUrl: z.preprocess(emptyToUndefined, z.string().trim().url().optional()),
  attachmentPublicId: z.preprocess(emptyToUndefined, z.string().trim().max(200).optional()),
});

export const updateInvestmentSchema = createInvestmentSchema.partial().refine(
  (value) => Object.keys(value).length > 0,
  { message: "Provide at least one field to update." }
);

export const investmentListQuerySchema = paginationSchema.extend({
  category: z.string().trim().max(80).optional(),
  method: z.enum(["Bank Transfer", "Cash", "Cheque"]).optional(),
});

export const investmentSummaryQuerySchema = z.object({
  month: monthKeySchema.optional(),
});
