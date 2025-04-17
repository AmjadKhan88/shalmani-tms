import { asyncHandler } from "../../middleware/async.js";
import { sendCreated, sendSuccess } from "../../utils/apiResponse.js";
import { pendingPaymentService } from "./pending-payment.service.js";

export const list = asyncHandler(async (req, res) => {
  const { items, meta } = await pendingPaymentService.listPending(req.query);
  return sendSuccess(res, { message: "Pending payments.", data: items, meta });
});

export const create = asyncHandler(async (req, res) => {
  const payment = await pendingPaymentService.createPending(req.body, req);
  return sendCreated(res, {
    message: "Pending payment created.",
    data: await pendingPaymentService.getPending(payment._id),
  });
});

export const getOne = asyncHandler(async (req, res) => {
  const payment = await pendingPaymentService.getPending(req.params.id);
  return sendSuccess(res, { message: "Pending payment.", data: payment });
});

export const update = asyncHandler(async (req, res) => {
  await pendingPaymentService.updatePending(req.params.id, req.body, req);
  return sendSuccess(res, {
    message: "Pending payment updated.",
    data: await pendingPaymentService.getPending(req.params.id),
  });
});

export const remove = asyncHandler(async (req, res) => {
  await pendingPaymentService.voidPending(req.params.id, req.body?.reason, req);
  return sendSuccess(res, {
    message: "Pending payment deleted.",
    data: { voided: true },
  });
});

export const createReceipt = asyncHandler(async (req, res) => {
  const { receipt, payment } = await pendingPaymentService.createReceipt(
    req.params.id,
    req.body,
    req
  );
  return sendCreated(res, {
    message: "Receipt recorded.",
    data: {
      receipt: receipt.toJSON(),
      payment: {
        id: String(payment._id),
        totalAmount: payment.totalAmount,
        receivedTotal: payment.receivedTotal,
        pending: Math.max(0, payment.totalAmount - payment.receivedTotal),
        status: payment.status,
      },
    },
  });
});

export const listReceipts = asyncHandler(async (req, res) => {
  const { items, meta } = await pendingPaymentService.listReceipts(
    req.params.id,
    req.query
  );
  return sendSuccess(res, { message: "Receipts.", data: items, meta });
});

export const removeReceipt = asyncHandler(async (req, res) => {
  await pendingPaymentService.voidReceipt(req.params.id, req.body?.reason, req);
  return sendSuccess(res, { message: "Receipt voided.", data: { voided: true } });
});

export const summary = asyncHandler(async (_req, res) => {
  const data = await pendingPaymentService.getSummary();
  return sendSuccess(res, { message: "Pending payments summary.", data });
});
