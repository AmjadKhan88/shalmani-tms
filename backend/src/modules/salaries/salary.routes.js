import { Router } from "express";
import { protect } from "../../middleware/auth.js";
import { requireWrite } from "../../middleware/roles.js";
import { writeLimiter } from "../../middleware/rateLimit.js";
import { validateBody, validateParams, validateQuery } from "../../middleware/validate.js";
import { idParamSchema, staffIdParamSchema, voidSchema } from "../../utils/validation.js";
import * as salaryController from "./salary.controller.js";
import {
  createSalaryMonthSchema,
  createSalaryPaymentSchema,
  salaryMonthListQuerySchema,
  salaryPaymentListQuerySchema,
  updateSalaryMonthSchema,
} from "./salary.validation.js";

const router = Router();
router.use(protect);

router.get(
  "/staff/:staffId/salary-months",
  validateParams(staffIdParamSchema),
  validateQuery(salaryMonthListQuerySchema),
  salaryController.listMonths
);

router.post(
  "/staff/:staffId/salary-months",
  writeLimiter,
  requireWrite,
  validateParams(staffIdParamSchema),
  validateBody(createSalaryMonthSchema),
  salaryController.createMonth
);

router.patch(
  "/salary-months/:id",
  writeLimiter,
  requireWrite,
  validateParams(idParamSchema),
  validateBody(updateSalaryMonthSchema),
  salaryController.updateMonth
);

router.delete(
  "/salary-months/:id",
  writeLimiter,
  requireWrite,
  validateParams(idParamSchema),
  validateBody(voidSchema),
  salaryController.voidMonth
);

router.get(
  "/salary-months/:id/payments",
  validateParams(idParamSchema),
  validateQuery(salaryPaymentListQuerySchema),
  salaryController.listPayments
);

router.post(
  "/salary-months/:id/payments",
  writeLimiter,
  requireWrite,
  validateParams(idParamSchema),
  validateBody(createSalaryPaymentSchema),
  salaryController.createPayment
);

router.delete(
  "/salary-payments/:id",
  writeLimiter,
  requireWrite,
  validateParams(idParamSchema),
  validateBody(voidSchema),
  salaryController.voidPayment
);

export default router;
