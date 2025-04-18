import { z } from "zod";
import {
  booleanSchema,
  emptyToUndefined,
  moneySchema,
  monthKeySchema,
  optionalDateSchema,
  paginationSchema,
  positiveMoneySchema,
} from "../../utils/validation.js";

export const createSalaryMonthSchema = z.object({
  monthKey: monthKeySchema,
  date: optionalDateSchema,
  salary: moneySchema.optional(),
  description: z.preprocess(
    emptyToUndefined,
    z.string().trim().max(200).optional()
  ),
  advance: moneySchema.optional(),
  debit: moneySchema.optional(),
  note: z.preprocess(emptyToUndefined, z.string().trim().max(500).optional()),
  method: z.enum(["Cash", "Bank"]).optional(),
});

export const updateSalaryMonthSchema = createSalaryMonthSchema
  .partial()
  .refine((value) => Object.keys(value).length > 0, {
    message: "Provide at least one field to update.",
  });

export const createSalaryPaymentSchema = z.object({
  amount: positiveMoneySchema,
  date: optionalDateSchema,
  method: z.enum(["Cash", "Bank"]).optional(),
  reference: z.preprocess(emptyToUndefined, z.string().trim().max(100).optional()),
  note: z.preprocess(emptyToUndefined, z.string().trim().max(500).optional()),
});

export const salaryMonthListQuerySchema = paginationSchema;

export const salaryPaymentListQuerySchema = paginationSchema.extend({
  includeVoided: booleanSchema,
});
