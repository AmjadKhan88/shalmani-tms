import { asyncHandler } from "../../middleware/async.js";
import { sendCreated, sendSuccess } from "../../utils/apiResponse.js";
import * as staffService from "./staff.service.js";
import * as salaryService from "../salaries/salary.service.js";

export const list = asyncHandler(async (req, res) => {
  const { items, meta } = await staffService.listStaff(req.query);
  return sendSuccess(res, {
    message: "Staff list.",
    data: items,
    meta,
  });
});

export const create = asyncHandler(async (req, res) => {
  const staff = await staffService.createStaff(req.body, req);
  return sendCreated(res, {
    message: "Staff member created.",
    data: staffService.staffDto(staff),
  });
});

export const getOne = asyncHandler(async (req, res) => {
  const staff = await staffService.getStaff(req.params.id);
  return sendSuccess(res, {
    message: "Staff member.",
    data: staffService.staffDto(staff),
  });
});

export const update = asyncHandler(async (req, res) => {
  const staff = await staffService.updateStaff(req.params.id, req.body, req);
  return sendSuccess(res, {
    message: "Staff member updated.",
    data: staffService.staffDto(staff),
  });
});

export const account = asyncHandler(async (req, res) => {
  const data = await salaryService.getAccount(req.params.id, req.query.month);
  return sendSuccess(res, { message: "Salary account.", data });
});

export const history = asyncHandler(async (req, res) => {
  const events = await salaryService.getHistory(req.params.id);
  return sendSuccess(res, {
    message: "Salary account history.",
    data: events,
    meta: { total: events.length },
  });
});
