import { Router } from "express";
import { protect } from "../../middleware/auth.js";
import { requireWrite } from "../../middleware/roles.js";
import { writeLimiter } from "../../middleware/rateLimit.js";
import { validateBody, validateParams, validateQuery } from "../../middleware/validate.js";
import { idParamSchema, voidSchema } from "../../utils/validation.js";
import * as controller from "./investment.controller.js";
import {
  createInvestmentSchema,
  investmentListQuerySchema,
  investmentSummaryQuerySchema,
  updateInvestmentSchema,
} from "./investment.validation.js";

const router = Router();
router.use(protect);

router.get("/summary", validateQuery(investmentSummaryQuerySchema), controller.summary);
router.get("/", validateQuery(investmentListQuerySchema), controller.list);
router.post(
  "/",
  writeLimiter,
  requireWrite,
  validateBody(createInvestmentSchema),
  controller.create
);
router.patch(
  "/:id",
  writeLimiter,
  requireWrite,
  validateParams(idParamSchema),
  validateBody(updateInvestmentSchema),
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

export default router;
