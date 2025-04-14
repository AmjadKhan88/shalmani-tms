import { asyncHandler } from "../../middleware/async.js";
import { sendCreated, sendSuccess } from "../../utils/apiResponse.js";
import { investmentService } from "./investment.service.js";

export const list = asyncHandler(async (req, res) => {
  const { items, meta } = await investmentService.listInvestments(req.query);
  return sendSuccess(res, { message: "Investments.", data: items, meta });
});

export const create = asyncHandler(async (req, res) => {
  const investment = await investmentService.createInvestment(req.body, req);
  return sendCreated(res, {
    message: "Investment created.",
    data: investmentService.investmentDto(investment),
  });
});

export const update = asyncHandler(async (req, res) => {
  const investment = await investmentService.updateInvestment(
    req.params.id,
    req.body,
    req
  );
  return sendSuccess(res, {
    message: "Investment updated.",
    data: investmentService.investmentDto(investment),
  });
});

export const remove = asyncHandler(async (req, res) => {
  await investmentService.voidInvestment(req.params.id, req.body?.reason, req);
  return sendSuccess(res, {
    message: "Investment deleted.",
    data: { voided: true },
  });
});

export const summary = asyncHandler(async (req, res) => {
  const data = await investmentService.getInvestmentSummary(req.query.month);
  return sendSuccess(res, { message: "Investments summary.", data });
});
