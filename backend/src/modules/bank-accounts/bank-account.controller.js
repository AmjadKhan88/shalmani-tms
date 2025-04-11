import { asyncHandler } from "../../middleware/async.js";
import { sendCreated, sendSuccess } from "../../utils/apiResponse.js";
import { bankAccountService } from "./bank-account.service.js";

export const list = asyncHandler(async (req, res) => {
  const { items, meta } = await bankAccountService.listAccounts(req.query);
  return sendSuccess(res, { message: "Bank accounts.", data: items, meta });
});

export const create = asyncHandler(async (req, res) => {
  const account = await bankAccountService.createAccount(req.body, req);
  return sendCreated(res, {
    message: "Bank account created.",
    data: await bankAccountService.getAccount(account._id),
  });
});

export const getOne = asyncHandler(async (req, res) => {
  const account = await bankAccountService.getAccount(req.params.id);
  return sendSuccess(res, { message: "Bank account.", data: account });
});

export const update = asyncHandler(async (req, res) => {
  await bankAccountService.updateAccount(req.params.id, req.body, req);
  return sendSuccess(res, {
    message: "Bank account updated.",
    data: await bankAccountService.getAccount(req.params.id),
  });
});

export const listTransactions = asyncHandler(async (req, res) => {
  const { items, meta } = await bankAccountService.listTransactions(
    req.params.id,
    req.query
  );
  return sendSuccess(res, { message: "Bank transactions.", data: items, meta });
});

export const createTransaction = asyncHandler(async (req, res) => {
  const transaction = await bankAccountService.createTransaction(
    req.params.id,
    req.body,
    req
  );
  return sendCreated(res, {
    message: "Bank transaction created.",
    data: bankAccountService.transactionDto(transaction),
  });
});

export const updateTransaction = asyncHandler(async (req, res) => {
  const transaction = await bankAccountService.updateTransaction(
    req.params.id,
    req.body,
    req
  );
  return sendSuccess(res, {
    message: "Bank transaction updated.",
    data: bankAccountService.transactionDto(transaction),
  });
});

export const voidTransaction = asyncHandler(async (req, res) => {
  await bankAccountService.voidTransaction(req.params.id, req.body?.reason, req);
  return sendSuccess(res, {
    message: "Bank transaction voided.",
    data: { voided: true },
  });
});

export const summary = asyncHandler(async (req, res) => {
  const data = await bankAccountService.getSummary(req.query.month);
  return sendSuccess(res, { message: "Bank account monthly summary.", data });
});
