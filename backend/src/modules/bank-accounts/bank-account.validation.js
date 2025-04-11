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

export const createBankAccountSchema = z.object({
  name: z.string().trim().min(2).max(120),
  short: z
    .string()
    .trim()
    .min(2)
    .max(8)
    .transform((value) => value.toUpperCase()),
  accountTitle: z.string().trim().min(2).max(160),
  accountNumber: z.string().trim().min(4).max(60),
  type: z.preprocess(emptyToUndefined, z.string().trim().max(80).optional()),
  openingBalance: moneySchema.optional(),
  tone: z.preprocess(emptyToUndefined, z.string().trim().max(40).optional()),
  isActive: booleanSchema,
});

export const updateBankAccountSchema = createBankAccountSchema.partial().refine(
  (value) => Object.keys(value).length > 0,
  { message: "Provide at least one field to update." }
);

export const bankAccountListQuerySchema = paginationSchema.extend({
  isActive: booleanSchema,
});

export const createBankTransactionSchema = z.object({
  date: optionalDateSchema,
  type: z.enum(["received", "sent"]),
  name: z.string().trim().min(1).max(160),
  description: z.preprocess(emptyToUndefined, z.string().trim().max(300).optional()),
  amount: positiveMoneySchema,
  reference: z.preprocess(emptyToUndefined, z.string().trim().max(120).optional()),
  attachmentUrl: z.preprocess(emptyToUndefined, z.string().trim().url().optional()),
  attachmentPublicId: z.preprocess(emptyToUndefined, z.string().trim().max(200).optional()),
});

export const updateBankTransactionSchema = createBankTransactionSchema
  .partial()
  .refine((value) => Object.keys(value).length > 0, {
    message: "Provide at least one field to update.",
  });

export const bankTransactionListQuerySchema = paginationSchema.extend({
  type: z.enum(["received", "sent"]).optional(),
  includeVoided: booleanSchema,
});

export const bankSummaryQuerySchema = z.object({
  month: monthKeySchema.optional(),
});
