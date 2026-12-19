import { z } from "zod";
import { moneySchema } from "../../utils/validation.js";

const yearSchema = z.coerce
  .number({ invalid_type_error: "Year must be a number." })
  .int("Year must be a whole number.")
  .min(2000, "Year must be 2000 or later.")
  .max(2100, "Year must be 2100 or earlier.");

const vehicleNoSchema = z
  .string()
  .trim()
  .min(1, "Vehicle number is required.")
  .max(40, "Vehicle number is too long.")
  .transform((value) => value.toUpperCase());

const monthEntrySchema = z.object({
  month: z.coerce.number().int().min(1).max(12),
  amount: moneySchema,
});

const monthsSchema = z
  .array(monthEntrySchema)
  .min(1, "Add at least one month.")
  .max(12, "A year has only 12 months.")
  .superRefine((months, context) => {
    const seen = new Set();
    months.forEach((entry, index) => {
      if (seen.has(entry.month)) {
        context.addIssue({
          code: "custom",
          path: [index, "month"],
          message: "Each month can appear only once.",
        });
      }
      seen.add(entry.month);
    });
  });

export const createOwnVehicleSavingSchema = z.object({
  vehicleNo: vehicleNoSchema,
  year: yearSchema,
  months: monthsSchema,
});

export const updateOwnVehicleSavingSchema = z.object({
  months: monthsSchema,
});

export const ownVehicleYearQuerySchema = z.object({
  year: yearSchema.optional(),
});

export const ownVehicleDetailQuerySchema = z.object({
  vehicleNo: vehicleNoSchema,
  year: yearSchema.optional(),
});

export const ownVehicleParamsSchema = z.object({
  vehicleNo: vehicleNoSchema,
  year: yearSchema,
});
