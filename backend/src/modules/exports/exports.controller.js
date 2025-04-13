import mongoose from "mongoose";
import { asyncHandler } from "../../middleware/async.js";
import { AppError } from "../../utils/AppError.js";
import { salaryService } from "../salaries/salary.service.js";

export const salaryCsv = asyncHandler(async (req, res) => {
  const staffId = String(req.params.staffId || "").replace(/\.csv$/i, "");
  if (!staffId) throw new AppError("A staff id is required.", 400);
  if (!mongoose.Types.ObjectId.isValid(staffId)) {
    throw new AppError("A valid staff id is required.", 400);
  }

  const { filename, csv } = await salaryService.exportSalaryCsv(staffId);
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
  res.setHeader("Cache-Control", "no-store");
  return res.status(200).send(csv);
});
