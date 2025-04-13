import { Router } from "express";
import { protect } from "../../middleware/auth.js";
import { validateQuery } from "../../middleware/validate.js";
import * as controller from "./dashboard.controller.js";
import { activityQuerySchema } from "./dashboard.validation.js";

const router = Router();
router.use(protect);

router.get("/summary", controller.summary);
router.get("/activity", validateQuery(activityQuerySchema), controller.activity);

export default router;
