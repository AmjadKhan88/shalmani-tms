import { Router } from "express";
import { protect } from "../../middleware/auth.js";
import { requireWrite } from "../../middleware/roles.js";
import { writeLimiter } from "../../middleware/rateLimit.js";
import { validateBody, validateParams, validateQuery } from "../../middleware/validate.js";
import * as controller from "./own-vehicle.controller.js";
import {
  createOwnVehicleSavingSchema,
  ownVehicleDetailQuerySchema,
  ownVehicleParamsSchema,
  ownVehicleYearQuerySchema,
  updateOwnVehicleSavingSchema,
} from "./own-vehicle.validation.js";

const router = Router();
router.use(protect);

router.get("/summary", validateQuery(ownVehicleYearQuerySchema), controller.summary);
router.get("/detail", validateQuery(ownVehicleDetailQuerySchema), controller.detail);
router.get("/", validateQuery(ownVehicleYearQuerySchema), controller.list);
router.post(
  "/",
  writeLimiter,
  requireWrite,
  validateBody(createOwnVehicleSavingSchema),
  controller.create
);
router.patch(
  "/:vehicleNo/:year",
  writeLimiter,
  requireWrite,
  validateParams(ownVehicleParamsSchema),
  validateBody(updateOwnVehicleSavingSchema),
  controller.update
);
router.delete(
  "/:vehicleNo/:year",
  writeLimiter,
  requireWrite,
  validateParams(ownVehicleParamsSchema),
  controller.remove
);

export default router;
