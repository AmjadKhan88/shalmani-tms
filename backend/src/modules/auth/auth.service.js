import jwt from "jsonwebtoken";
import { env } from "../../config/env.js";
import { AppError } from "../../utils/AppError.js";
import { durationToMs } from "../../utils/duration.js";
import { hashPassword, verifyPassword } from "../../utils/password.js";
import { recordAudit } from "../../utils/audit.js";
import { User } from "./user.model.js";

const ACCESS_COOKIE = "accessToken";
const REFRESH_COOKIE = "refreshToken";
const REFRESH_COOKIE_PATH = "/api/v1/auth";
const ISSUER = "geo-shalmani-tms";

function cookieBase() {
  return {
    httpOnly: true,
    secure: env.isProd,
    // Vercel frontend and backend commonly have different origins. Browsers
    // require SameSite=None;Secure before sending auth cookies on those API
    // requests. Keep Lax for local development.
    sameSite: env.isProd ? "none" : "lax",
    ...(env.COOKIE_DOMAIN ? { domain: env.COOKIE_DOMAIN } : {}),
  };
}

function signTokens(user) {
  const common = {
    sub: String(user._id),
    role: user.role,
    tv: Number(user.tokenVersion || 0),
  };
  const accessToken = jwt.sign({ ...common, type: "access" }, env.JWT_SECRET, {
    expiresIn: env.JWT_EXPIRES_IN,
    issuer: ISSUER,
  });
  const refreshToken = jwt.sign({ ...common, type: "refresh" }, env.JWT_REFRESH_SECRET, {
    expiresIn: env.JWT_REFRESH_EXPIRES_IN,
    issuer: ISSUER,
  });
  return { accessToken, refreshToken };
}

export function setAuthCookies(res, tokens) {
  res.cookie(ACCESS_COOKIE, tokens.accessToken, {
    ...cookieBase(),
    path: "/",
    maxAge: durationToMs(env.JWT_EXPIRES_IN, 15 * 60 * 1000),
  });
  res.cookie(REFRESH_COOKIE, tokens.refreshToken, {
    ...cookieBase(),
    path: REFRESH_COOKIE_PATH,
    maxAge: durationToMs(env.JWT_REFRESH_EXPIRES_IN, 7 * 24 * 60 * 60 * 1000),
  });
}

export function clearAuthCookies(res) {
  res.clearCookie(ACCESS_COOKIE, { ...cookieBase(), path: "/" });
  res.clearCookie(REFRESH_COOKIE, { ...cookieBase(), path: REFRESH_COOKIE_PATH });
}

function publicUser(user) {
  return user.toJSON();
}

export async function login({ email, password, req, res }) {
  const user = await User.findOne({ email: String(email).toLowerCase() }).select("+passwordHash");
  const valid = user ? await verifyPassword(password, user.passwordHash) : false;

  if (!user || !valid || !user.isActive) {
    throw new AppError("Invalid email or password.", 401);
  }

  user.lastLoginAt = new Date();
  await user.save({ validateBeforeSave: false });

  setAuthCookies(res, signTokens(user));

  await recordAudit({
    req,
    actorId: user._id,
    action: "login",
    entityType: "User",
    entityId: user._id,
  });

  return {
    user: publicUser(user),
    accessExpiresIn: env.JWT_EXPIRES_IN,
    refreshExpiresIn: env.JWT_REFRESH_EXPIRES_IN,
  };
}

export async function refreshSession({ req, res }) {
  const token = req.cookies?.[REFRESH_COOKIE];
  if (!token) throw new AppError("No refresh session found. Please sign in.", 401);

  let payload;
  try {
    payload = jwt.verify(token, env.JWT_REFRESH_SECRET, { issuer: ISSUER });
  } catch {
    clearAuthCookies(res);
    throw new AppError("Session expired. Please sign in again.", 401);
  }

  if (payload.type !== "refresh") {
    clearAuthCookies(res);
    throw new AppError("Invalid refresh session.", 401);
  }

  const user = await User.findOne({ _id: payload.sub, isActive: true });
  if (!user || Number(payload.tv || 0) !== Number(user.tokenVersion || 0)) {
    clearAuthCookies(res);
    throw new AppError("Session is no longer valid. Please sign in again.", 401);
  }

  setAuthCookies(res, signTokens(user));
  return { user: publicUser(user), accessExpiresIn: env.JWT_EXPIRES_IN };
}

export async function logout({ req, res }) {
  clearAuthCookies(res);
  if (req.user) {
    await recordAudit({
      req,
      actorId: req.user._id,
      action: "logout",
      entityType: "User",
      entityId: req.user._id,
    });
  }
  return true;
}

export async function changePassword({ req, res, currentPassword, newPassword }) {
  const user = await User.findById(req.user._id).select("+passwordHash");
  if (!user || !user.isActive) throw new AppError("Account not found.", 404);

  const valid = await verifyPassword(currentPassword, user.passwordHash);
  if (!valid) throw new AppError("Current password is incorrect.", 401);

  if (await verifyPassword(newPassword, user.passwordHash)) {
    throw new AppError("New password must be different from the current password.", 422);
  }

  user.passwordHash = await hashPassword(newPassword);
  user.tokenVersion = Number(user.tokenVersion || 0) + 1;
  user.lastPasswordChangeAt = new Date();
  await user.save();

  setAuthCookies(res, signTokens(user));

  await recordAudit({
    req,
    actorId: user._id,
    action: "password.change",
    entityType: "User",
    entityId: user._id,
  });

  return { user: publicUser(user) };
}

export async function listUsers() {
  return User.find().sort({ name: 1 });
}
