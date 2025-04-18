import { asyncHandler } from "../../middleware/async.js";
import { sendCreated, sendSuccess } from "../../utils/apiResponse.js";
import * as salaryService from "./salary.service.js";

export const listMonths = asyncHandler(async (req, res) => {
  const { items, meta } = await salaryService.listMonths(req.params.staffId, req.query);
  return sendSuccess(res, { message: "Salary records.", data: items, meta });
});

export const createMonth = asyncHandler(async (req, res) => {
  const month = await salaryService.createMonth(req.params.staffId, req.body, req);
  return sendCreated(res, {
    message: "Salary record created.",
    data: salaryService.salaryMonthDto(month),
  });
});

export const updateMonth = asyncHandler(async (req, res) => {
  const month = await salaryService.updateMonth(req.params.id, req.body, req);
  return sendSuccess(res, {
    message: "Salary record updated.",
    data: salaryService.salaryMonthDto(month),
  });
});

export const voidMonth = asyncHandler(async (req, res) => {
  await salaryService.voidMonth(req.params.id, req.body?.reason, req);
  return sendSuccess(res, {
    message: "Salary record deleted.",
    data: { voided: true },
  });
});

export const createPayment = asyncHandler(async (req, res) => {
  const { payment, month } = await salaryService.createPayment(
    req.params.id,
    req.body,
    req
  );
  return sendCreated(res, {
    message: "Salary payment recorded.",
    data: {
      payment: salaryService.salaryPaymentDto(payment),
      month: salaryService.salaryMonthDto(month),
    },
  });
});

export const listPayments = asyncHandler(async (req, res) => {
  const { items, meta } = await salaryService.listPayments(req.params.id, req.query);
  return sendSuccess(res, { message: "Salary payments.", data: items, meta });
});

export const voidPayment = asyncHandler(async (req, res) => {
  await salaryService.voidPayment(req.params.id, req.body?.reason, req);
  return sendSuccess(res, {
    message: "Salary payment voided.",
    data: { voided: true },
  });
});
