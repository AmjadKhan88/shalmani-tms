import { asyncHandler } from "../../middleware/async.js";
import { sendSuccess } from "../../utils/apiResponse.js";
import * as authService from "./auth.service.js";

export const login = asyncHandler(async (req, res) => {
  const data = await authService.login({
    email: req.body.email,
    password: req.body.password,
    req,
    res,
  });
  return sendSuccess(res, { message: "Signed in successfully.", data });
});

export const refresh = asyncHandler(async (req, res) => {
  const data = await authService.refreshSession({ req, res });
  return sendSuccess(res, { message: "Session refreshed.", data });
});

export const logout = asyncHandler(async (req, res) => {
  await authService.logout({ req, res });
  return sendSuccess(res, { message: "Signed out successfully.", data: { signedOut: true } });
});

export const me = asyncHandler(async (req, res) => {
  return sendSuccess(res, { message: "Authenticated user.", data: { user: req.user.toJSON() } });
});

export const changePassword = asyncHandler(async (req, res) => {
  const data = await authService.changePassword({
    req,
    res,
    currentPassword: req.body.currentPassword,
    newPassword: req.body.newPassword,
  });
  return sendSuccess(res, { message: "Password updated successfully.", data });
});
