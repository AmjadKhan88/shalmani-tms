import { Router } from "express";
import { protect } from "../../middleware/auth.js";
import { requireWrite } from "../../middleware/roles.js";
import { writeLimiter } from "../../middleware/rateLimit.js";
import { validateBody, validateParams, validateQuery } from "../../middleware/validate.js";
import { idParamSchema, voidSchema } from "../../utils/validation.js";
import * as controller from "./bank-account.controller.js";
import {
  bankAccountListQuerySchema,
  bankSummaryQuerySchema,
  bankTransactionListQuerySchema,
  createBankAccountSchema,
  createBankTransactionSchema,
  updateBankAccountSchema,
  updateBankTransactionSchema,
} from "./bank-account.validation.js";

const router = Router();
router.use(protect);

router.get("/summary", validateQuery(bankSummaryQuerySchema), controller.summary);
router.get("/", validateQuery(bankAccountListQuerySchema), controller.list);
router.post(
  "/",
  writeLimiter,
  requireWrite,
  validateBody(createBankAccountSchema),
  controller.create
);

router.get(
  "/:id/transactions",
  validateParams(idParamSchema),
  validateQuery(bankTransactionListQuerySchema),
  controller.listTransactions
);
router.post(
  "/:id/transactions",
  writeLimiter,
  requireWrite,
  validateParams(idParamSchema),
  validateBody(createBankTransactionSchema),
  controller.createTransaction
);

router.patch(
  "/:id",
  writeLimiter,
  requireWrite,
  validateParams(idParamSchema),
  validateBody(updateBankAccountSchema),
  controller.update
);
router.get("/:id", validateParams(idParamSchema), controller.getOne);

// Transactions are also addressable by their own id for edits and voids.
router.patch(
  "/transactions/:id",
  writeLimiter,
  requireWrite,
  validateParams(idParamSchema),
  validateBody(updateBankTransactionSchema),
  controller.updateTransaction
);
router.delete(
  "/transactions/:id",
  writeLimiter,
  requireWrite,
  validateParams(idParamSchema),
  validateBody(voidSchema),
  controller.voidTransaction
);

export default router;
