import { Router } from "express";
import { protect } from "../../middleware/auth.js";
import { requireWrite } from "../../middleware/roles.js";
import { writeLimiter } from "../../middleware/rateLimit.js";
import { validateBody, validateParams, validateQuery } from "../../middleware/validate.js";
import { idParamSchema, voidSchema } from "../../utils/validation.js";
import * as controller from "./pending-payment.controller.js";
import {
  createPendingPaymentSchema,
  createPendingReceiptSchema,
  pendingListQuerySchema,
  pendingReceiptListQuerySchema,
  updatePendingPaymentSchema,
} from "./pending-payment.validation.js";

const router = Router();
router.use(protect);

router.get("/summary", controller.summary);
router.get("/", validateQuery(pendingListQuerySchema), controller.list);
router.post(
  "/",
  writeLimiter,
  requireWrite,
  validateBody(createPendingPaymentSchema),
  controller.create
);

router.delete(
  "/receipts/:id",
  writeLimiter,
  requireWrite,
  validateParams(idParamSchema),
  validateBody(voidSchema),
  controller.removeReceipt
);

router.get(
  "/:id/receipts",
  validateParams(idParamSchema),
  validateQuery(pendingReceiptListQuerySchema),
  controller.listReceipts
);
router.post(
  "/:id/receipts",
  writeLimiter,
  requireWrite,
  validateParams(idParamSchema),
  validateBody(createPendingReceiptSchema),
  controller.createReceipt
);

router.patch(
  "/:id",
  writeLimiter,
  requireWrite,
  validateParams(idParamSchema),
  validateBody(updatePendingPaymentSchema),
  controller.update
);
router.delete(
  "/:id",
  writeLimiter,
  requireWrite,
  validateParams(idParamSchema),
  validateBody(voidSchema),
  controller.remove
);
router.get("/:id", validateParams(idParamSchema), controller.getOne);

export default router;
