import { Router } from "express";
import { protect } from "../../middleware/auth.js";
import { requireWrite } from "../../middleware/roles.js";
import { writeLimiter } from "../../middleware/rateLimit.js";
import { validateBody } from "../../middleware/validate.js";
import * as controller from "./notifications.controller.js";
import {
  paymentReceiptSchema,
  paymentReminderSchema,
  salaryStatementSchema,
  testEmailSchema,
} from "./notifications.validation.js";

const router = Router();
router.use(protect, requireWrite);

router.post(
  "/salary-statement",
  writeLimiter,
  validateBody(salaryStatementSchema),
  controller.salaryStatement
);
router.post(
  "/payment-reminder",
  writeLimiter,
  validateBody(paymentReminderSchema),
  controller.paymentReminder
);
router.post(
  "/payment-receipt",
  writeLimiter,
  validateBody(paymentReceiptSchema),
  controller.paymentReceipt
);
router.post(
  "/test-email",
  writeLimiter,
  validateBody(testEmailSchema),
  controller.testEmail
);

export default router;
