import { asyncHandler } from "../../middleware/async.js";
import { sendCreated, sendSuccess } from "../../utils/apiResponse.js";
import { sparePartService } from "./spare-part.service.js";

export const list = asyncHandler(async (req, res) => {
  const { items, meta } = await sparePartService.listSpareParts(req.query);
  return sendSuccess(res, { message: "Spare parts.", data: items, meta });
});

export const create = asyncHandler(async (req, res) => {
  const part = await sparePartService.createSparePart(req.body, req);
  return sendCreated(res, {
    message: "Spare part record created.",
    data: sparePartService.sparePartDto(part),
  });
});

export const update = asyncHandler(async (req, res) => {
  const part = await sparePartService.updateSparePart(req.params.id, req.body, req);
  return sendSuccess(res, {
    message: "Spare part record updated.",
    data: sparePartService.sparePartDto(part),
  });
});

export const remove = asyncHandler(async (req, res) => {
  await sparePartService.deleteSparePart(req.params.id, req);
  return sendSuccess(res, {
    message: "Spare part record deleted.",
    data: { deleted: true },
  });
});

export const summary = asyncHandler(async (req, res) => {
  const data = await sparePartService.getSpareSummary(req.query.month);
  return sendSuccess(res, { message: "Spare parts summary.", data });
});
