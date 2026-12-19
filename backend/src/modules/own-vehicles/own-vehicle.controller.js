import { asyncHandler } from "../../middleware/async.js";
import { sendCreated, sendSuccess } from "../../utils/apiResponse.js";
import { monthKeyNow } from "../../utils/month.js";
import { ownVehicleService } from "./own-vehicle.service.js";

export const list = asyncHandler(async (req, res) => {
  const rows = await ownVehicleService.listYearlySavings(req.query.year);
  return sendSuccess(res, {
    message: "Own vehicle yearly savings.",
    data: rows,
    meta: { year: Number(req.query.year) || Number(monthKeyNow().slice(0, 4)) },
  });
});

export const summary = asyncHandler(async (req, res) => {
  const data = await ownVehicleService.getSummary(req.query.year);
  return sendSuccess(res, { message: "Own vehicle savings summary.", data });
});

export const detail = asyncHandler(async (req, res) => {
  const data = await ownVehicleService.getVehicleYearDetail(
    req.query.vehicleNo,
    req.query.year
  );
  return sendSuccess(res, { message: "Own vehicle monthly savings.", data });
});

export const create = asyncHandler(async (req, res) => {
  const data = await ownVehicleService.createVehicleYear(req.body, req);
  return sendCreated(res, {
    message: "Own vehicle saving record created.",
    data,
  });
});

export const update = asyncHandler(async (req, res) => {
  const data = await ownVehicleService.updateVehicleYear(
    req.params.vehicleNo,
    req.params.year,
    req.body,
    req
  );
  return sendSuccess(res, {
    message: "Own vehicle saving record updated.",
    data,
  });
});

export const remove = asyncHandler(async (req, res) => {
  await ownVehicleService.deleteVehicleYear(req.params.vehicleNo, req.params.year, req);
  return sendSuccess(res, {
    message: "Own vehicle saving record deleted.",
    data: { deleted: true },
  });
});
