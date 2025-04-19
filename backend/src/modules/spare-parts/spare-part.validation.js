import { z } from "zod";
import {
  emptyToUndefined,
  monthKeySchema,
  moneySchema,
  optionalDateSchema,
  paginationSchema,
  quantitySchema,
} from "../../utils/validation.js";

export const createSparePartSchema = z.object({
  date: optionalDateSchema,
  item: z.string().trim().min(1).max(160),
  description: z.preprocess(emptyToUndefined, z.string().trim().max(300).optional()),
  qty: quantitySchema,
  unitPrice: moneySchema,
  buyer: z.preprocess(emptyToUndefined, z.string().trim().max(120).optional()),
  vehicle: z.string().trim().min(1).max(40),
  status: z.enum(["Paid", "Pending"]).optional(),
  invoiceUrl: z.preprocess(emptyToUndefined, z.string().trim().url().optional()),
  invoicePublicId: z.preprocess(emptyToUndefined, z.string().trim().max(200).optional()),
});

export const updateSparePartSchema = createSparePartSchema.partial().refine(
  (value) => Object.keys(value).length > 0,
  { message: "Provide at least one field to update." }
);

export const sparePartListQuerySchema = paginationSchema.extend({
  status: z.enum(["Paid", "Pending"]).optional(),
  vehicle: z.string().trim().max(40).optional(),
});

export const spareSummaryQuerySchema = z.object({
  month: monthKeySchema.optional(),
});
