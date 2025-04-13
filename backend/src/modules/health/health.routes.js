import { Router } from "express";
import { asyncHandler } from "../../middleware/async.js";
import { dbPing, dbStatus } from "../../config/db.js";
import { sendSuccess } from "../../utils/apiResponse.js";

const router = Router();

router.get(
  "/",
  asyncHandler(async (_req, res) => {
    const ping = await dbPing();
    const payload = {
      status: ping ? "ok" : "degraded",
      database: dbStatus(),
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
      version: "1.0.0",
    };
    if (!ping) {
      return res.status(503).json({
        success: false,
        message: "Database is not available.",
        data: payload,
      });
    }
    return sendSuccess(res, { message: "Service healthy.", data: payload });
  })
);

export default router;
