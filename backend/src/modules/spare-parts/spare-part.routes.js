import { Router } from "express";
import { protect } from "../../middleware/auth.js";
import { requireWrite } from "../../middleware/roles.js";
import { writeLimiter } from "../../middleware/rateLimit.js";
import { validateBody, validateParams, validateQuery } from "../../middleware/validate.js";
import { idParamSchema } from "../../utils/validation.js";
import * as controller from "./spare-part.controller.js";
import {
  createSparePartSchema,
  sparePartListQuerySchema,
  spareSummaryQuerySchema,
  updateSparePartSchema,
} from "./spare-part.validation.js";

const router = Router();
router.use(protect);

router.get("/summary", validateQuery(spareSummaryQuerySchema), controller.summary);
router.get("/", validateQuery(sparePartListQuerySchema), controller.list);
router.post(
  "/",
  writeLimiter,
  requireWrite,
  validateBody(createSparePartSchema),
  controller.create
);
router.patch(
  "/:id",
  writeLimiter,
  requireWrite,
  validateParams(idParamSchema),
  validateBody(updateSparePartSchema),
  controller.update
);
router.delete(
  "/:id",
  writeLimiter,
  requireWrite,
  validateParams(idParamSchema),
  controller.remove
);

export default router;
