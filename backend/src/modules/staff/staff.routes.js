import { Router } from "express";
import { protect } from "../../middleware/auth.js";
import { requireWrite, WRITE_ROLES } from "../../middleware/roles.js";
import { writeLimiter } from "../../middleware/rateLimit.js";
import { validateBody, validateParams, validateQuery } from "../../middleware/validate.js";
import { idParamSchema, monthKeySchema } from "../../utils/validation.js";
import { z } from "zod";
import * as staffController from "./staff.controller.js";
import { createStaffSchema, staffListQuerySchema, updateStaffSchema } from "./staff.validation.js";

const router = Router();
router.use(protect);

router.get("/", validateQuery(staffListQuerySchema), staffController.list);
router.post(
  "/",
  writeLimiter,
  requireWrite,
  validateBody(createStaffSchema),
  staffController.create
);

const accountQuerySchema = z.object({ month: monthKeySchema.optional() });
router.get(
  "/:id/account",
  validateParams(idParamSchema),
  validateQuery(accountQuerySchema),
  staffController.account
);
router.get("/:id/history", validateParams(idParamSchema), staffController.history);
router.get("/:id", validateParams(idParamSchema), staffController.getOne);
router.patch(
  "/:id",
  writeLimiter,
  requireWrite,
  validateParams(idParamSchema),
  validateBody(updateStaffSchema),
  staffController.update
);

// Kept explicit for readability; reads are available to every signed-in role.
export const STAFF_READ_ROLES = ["admin", "accountant", "viewer", ...WRITE_ROLES];

export default router;
