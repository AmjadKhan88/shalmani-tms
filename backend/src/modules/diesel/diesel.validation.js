import { z } from "zod";
import {
  emptyToUndefined,
  moneySchema,
  objectIdSchema,
  optionalDateSchema,
  paginationSchema,
  positiveMoneySchema,
  quantitySchema,
} from "../../utils/validation.js";

const vehicleNoSchema = z
  .string()
  .trim()
  .min(1, "Vehicle number is required.")
  .max(40, "Vehicle number is too long.")
  .transform((value) => value.toUpperCase());

const pumpNameSchema = z.string().trim().min(1, "Pump name is required.").max(120);

const statusSchema = z.enum(["Pending", "Partially Paid", "Paid"]);

export const createDieselPurchaseSchema = z.object({
  date: optionalDateSchema,
  vehicleNo: vehicleNoSchema,
  pumpName: pumpNameSchema,
  quantity: quantitySchema,
  ratePerLitre: positiveMoneySchema,
  paidNow: moneySchema.optional(),
  paymentMethod: z.enum(["Cash", "Bank", "Cheque"]).optional(),
  comments: z.preprocess(emptyToUndefined, z.string().trim().max(300).optional()),
});

export const updateDieselPurchaseSchema = z
  .object({
    date: optionalDateSchema,
    vehicleNo: vehicleNoSchema.optional(),
    pumpName: pumpNameSchema.optional(),
    quantity: quantitySchema.optional(),
    ratePerLitre: positiveMoneySchema.optional(),
    comments: z.preprocess(emptyToUndefined, z.string().trim().max(300).optional()),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: "Provide at least one field to update.",
  });

export const addDieselPaymentSchema = z.object({
  date: optionalDateSchema,
  amount: positiveMoneySchema,
  method: z.enum(["Cash", "Bank", "Cheque"]).optional(),
  note: z.preprocess(emptyToUndefined, z.string().trim().max(200).optional()),
});

export const dieselListQuerySchema = paginationSchema.extend({
  status: statusSchema.optional(),
  vehicleNo: z.string().trim().max(40).optional(),
  pumpName: z.string().trim().max(120).optional(),
});

export const dieselSummaryQuerySchema = z.object({
  status: statusSchema.optional(),
  vehicleNo: z.string().trim().max(40).optional(),
  pumpName: z.string().trim().max(120).optional(),
  startDate: optionalDateSchema,
  endDate: optionalDateSchema,
});

export const dieselPaymentParamsSchema = z.object({
  id: objectIdSchema,
  paymentId: objectIdSchema,
});
