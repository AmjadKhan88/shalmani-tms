import { Router } from "express";
import { protect } from "../../middleware/auth.js";
import { salaryCsv } from "./exports.controller.js";

const router = Router();
router.use(protect);

router.get("/salary/:staffId.csv", salaryCsv);
router.get("/salary/:staffId", salaryCsv);

export default router;
