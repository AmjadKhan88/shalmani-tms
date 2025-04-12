import { asyncHandler } from "../../middleware/async.js";
import { sendSuccess } from "../../utils/apiResponse.js";
import { dashboardService } from "./dashboard.service.js";

export const summary = asyncHandler(async (_req, res) => {
  const data = await dashboardService.getDashboardSummary();
  return sendSuccess(res, { message: "Dashboard summary.", data });
});

export const activity = asyncHandler(async (req, res) => {
  const { items, meta } = await dashboardService.listActivity(req.query);
  return sendSuccess(res, { message: "Recent activity.", data: items, meta });
});
