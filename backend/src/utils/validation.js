import mongoose from "mongoose";
import { z } from "zod";

export const objectIdSchema = z
  .string()
  .trim()
  .refine((value) => mongoose.Types.ObjectId.isValid(value), "Invalid identifier.");

export const idParamSchema = z.object({ id: objectIdSchema });
export const staffIdParamSchema = z.object({ staffId: objectIdSchema });

export const monthKeySchema = z
  .string()
  .trim()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Month must use YYYY-MM format.");

export const moneySchema = z.preprocess(
  (value) => (typeof value === "string" && value.trim() !== "" ? Number(value) : value),
  z
    .number({ invalid_type_error: "Must be a number." })
    .finite("Must be a finite number.")
    .int("Must be a whole PKR amount.")
    .min(0, "Cannot be negative.")
);

export const positiveMoneySchema = z.preprocess(
  (value) => (typeof value === "string" && value.trim() !== "" ? Number(value) : value),
  z
    .number({ invalid_type_error: "Must be a number." })
    .finite("Must be a finite number.")
    .int("Must be a whole PKR amount.")
    .min(1, "Must be greater than zero.")
);

export const quantitySchema = z.preprocess(
  (value) => (typeof value === "string" && value.trim() !== "" ? Number(value) : value),
  z
    .number({ invalid_type_error: "Must be a number." })
    .finite("Must be a finite number.")
    .int("Must be a whole number.")
    .min(1, "Must be at least 1.")
);

export const optionalDateSchema = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
  z.coerce.date({ invalid_type_error: "Invalid date." }).optional()
);

export const requiredDateSchema = z.coerce.date({ invalid_type_error: "Invalid date." });

export const booleanSchema = z.preprocess((value) => {
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value === "boolean") return value;
  const text = String(value).trim().toLowerCase();
  if (["true", "1", "yes", "on"].includes(text)) return true;
  if (["false", "0", "no", "off"].includes(text)) return false;
  return value;
}, z.boolean().optional());

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(120).optional().default(""),
  sort: z.string().trim().max(80).optional(),
  startDate: optionalDateSchema,
  endDate: optionalDateSchema,
});

export const voidSchema = z.object({
  reason: z.string().trim().max(300).optional(),
});

export const emailSchema = z
  .string()
  .trim()
  .email("Enter a valid email address.")
  .max(160)
  .transform((value) => value.toLowerCase());

export const passwordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters.")
  .max(128, "Password must be at most 128 characters.")
  .refine((value) => /[A-Za-z]/.test(value) && /\d/.test(value), {
    message: "Password must include at least one letter and one number.",
  });

export function emptyToUndefined(value) {
  return typeof value === "string" && value.trim() === "" ? undefined : value;
}
