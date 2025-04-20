import { z } from "zod";
import {
  booleanSchema,
  emptyToUndefined,
  moneySchema,
  optionalDateSchema,
  paginationSchema,
} from "../../utils/validation.js";

const optionalEmail = z.preprocess(
  emptyToUndefined,
  z.string().trim().email("Enter a valid email address.").max(160).optional()
);

const optionalCnic = z.preprocess(
  emptyToUndefined,
  z
    .string()
    .trim()
    .regex(/^\d{13}$/, "CNIC must contain 13 digits.")
    .optional()
);

const optionalUrl = z.preprocess(
  emptyToUndefined,
  z.string().trim().url("Enter a valid URL.").optional()
);

export const createStaffSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters.").max(80),
  role: z.enum(["Driver", "Helper"]).optional(),
  phone: z.preprocess(emptyToUndefined, z.string().trim().max(30).optional()),
  email: optionalEmail,
  cnic: optionalCnic,
  joiningDate: optionalDateSchema,
  salary: moneySchema,
  daysWorked: z.coerce.number().int().min(0).max(30).optional(),
  deduction: moneySchema.optional(),
  status: z.enum(["active", "stopped"]).optional(),
  stopped: booleanSchema,
  note: z.preprocess(emptyToUndefined, z.string().trim().max(500).optional()),
  photoUrl: optionalUrl,
  photoPublicId: z.preprocess(emptyToUndefined, z.string().trim().max(200).optional()),
  isActive: booleanSchema,
});

export const updateStaffSchema = createStaffSchema.partial().refine(
  (value) => Object.keys(value).length > 0,
  { message: "Provide at least one field to update." }
);

export const staffListQuerySchema = paginationSchema.extend({
  role: z.enum(["Driver", "Helper"]).optional(),
  status: z.enum(["active", "stopped"]).optional(),
});
