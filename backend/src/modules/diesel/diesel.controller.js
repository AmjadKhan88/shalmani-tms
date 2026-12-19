import { asyncHandler } from "../../middleware/async.js";
import { sendCreated, sendSuccess } from "../../utils/apiResponse.js";
import { dieselService } from "./diesel.service.js";

export const list = asyncHandler(async (req, res) => {
  const { items, meta } = await dieselService.listDieselPurchases(req.query);
  return sendSuccess(res, { message: "Diesel purchases.", data: items, meta });
});

export const summary = asyncHandler(async (req, res) => {
  const data = await dieselService.getDieselSummary(req.query);
  return sendSuccess(res, { message: "Diesel account summary.", data });
});

export const get = asyncHandler(async (req, res) => {
  const data = await dieselService.getDieselPurchase(req.params.id);
  return sendSuccess(res, { message: "Diesel purchase.", data });
});

export const create = asyncHandler(async (req, res) => {
  const purchase = await dieselService.createDieselPurchase(req.body, req);
  return sendCreated(res, {
    message: "Diesel purchase recorded.",
    data: dieselService.dieselPurchaseDto(purchase),
  });
});

export const update = asyncHandler(async (req, res) => {
  const purchase = await dieselService.updateDieselPurchase(req.params.id, req.body, req);
  return sendSuccess(res, {
    message: "Diesel purchase updated.",
    data: dieselService.dieselPurchaseDto(purchase),
  });
});

export const addPayment = asyncHandler(async (req, res) => {
  const purchase = await dieselService.addDieselPayment(req.params.id, req.body, req);
  return sendCreated(res, {
    message: "Diesel payment recorded.",
    data: dieselService.dieselPurchaseDto(purchase),
  });
});

export const removePayment = asyncHandler(async (req, res) => {
  const purchase = await dieselService.removeDieselPayment(
    req.params.id,
    req.params.paymentId,
    req
  );
  return sendSuccess(res, {
    message: "Diesel payment removed.",
    data: dieselService.dieselPurchaseDto(purchase),
  });
});

export const remove = asyncHandler(async (req, res) => {
  await dieselService.deleteDieselPurchase(req.params.id, req);
  return sendSuccess(res, {
    message: "Diesel purchase deleted.",
    data: { deleted: true },
  });
});
