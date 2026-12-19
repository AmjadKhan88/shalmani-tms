import { Router } from "express";
import { protect } from "../../middleware/auth.js";
import { requireWrite } from "../../middleware/roles.js";
import { writeLimiter } from "../../middleware/rateLimit.js";
import { validateBody, validateParams, validateQuery } from "../../middleware/validate.js";
import { idParamSchema } from "../../utils/validation.js";
import * as controller from "./diesel.controller.js";
import {
  addDieselPaymentSchema,
  createDieselPurchaseSchema,
  dieselListQuerySchema,
  dieselPaymentParamsSchema,
  dieselSummaryQuerySchema,
  updateDieselPurchaseSchema,
} from "./diesel.validation.js";

const router = Router();
router.use(protect);

router.get("/summary", validateQuery(dieselSummaryQuerySchema), controller.summary);
router.get("/", validateQuery(dieselListQuerySchema), controller.list);
router.post(
  "/",
  writeLimiter,
  requireWrite,
  validateBody(createDieselPurchaseSchema),
  controller.create
);
router.get("/:id", validateParams(idParamSchema), controller.get);
router.patch(
  "/:id",
  writeLimiter,
  requireWrite,
  validateParams(idParamSchema),
  validateBody(updateDieselPurchaseSchema),
  controller.update
);
router.delete(
  "/:id",
  writeLimiter,
  requireWrite,
  validateParams(idParamSchema),
  controller.remove
);
router.post(
  "/:id/payments",
  writeLimiter,
  requireWrite,
  validateParams(idParamSchema),
  validateBody(addDieselPaymentSchema),
  controller.addPayment
);
router.delete(
  "/:id/payments/:paymentId",
  writeLimiter,
  requireWrite,
  validateParams(dieselPaymentParamsSchema),
  controller.removePayment
);

export default router;
