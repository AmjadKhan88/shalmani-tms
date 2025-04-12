import { z } from "zod";
import { paginationSchema } from "../../utils/validation.js";

export const activityQuerySchema = paginationSchema.extend({
  action: z.string().trim().max(40).optional(),
  entityType: z.string().trim().max(60).optional(),
});
