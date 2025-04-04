import jwt from "jsonwebtoken";
import { env } from "../config/env.js";
import { User } from "../modules/auth/user.model.js";
import { AppError } from "../utils/AppError.js";

function extractToken(req) {
  const header = req.headers.authorization || "";
  if (header.startsWith("Bearer ")) return header.slice(7).trim();
  return req.cookies?.accessToken || null;
}

async function resolveUser(token) {
  if (!token) throw new AppError("Authentication required. Please sign in.", 401);

  let payload;
  try {
    payload = jwt.verify(token, env.JWT_SECRET, { issuer: "geo-shalmani-tms" });
  } catch (error) {
    if (error.name === "TokenExpiredError") {
      throw new AppError("Your session has expired. Please sign in again.", 401);
    }
    throw new AppError("Invalid authentication token.", 401);
  }

  if (payload.type && payload.type !== "access") {
    throw new AppError("Invalid authentication token.", 401);
  }

  const user = await User.findOne({ _id: payload.sub, isActive: true });
  if (!user) throw new AppError("Account is inactive or no longer exists.", 401);
  if (Number(payload.tv || 0) !== Number(user.tokenVersion || 0)) {
    throw new AppError("Your session is no longer valid. Please sign in again.", 401);
  }
  return user;
}

export async function protect(req, _res, next) {
  try {
    req.user = await resolveUser(extractToken(req));
    next();
  } catch (error) {
    next(error instanceof AppError ? error : new AppError("Authentication failed.", 401));
  }
}

export async function optionalAuth(req, _res, next) {
  try {
    const token = extractToken(req);
    if (token) req.user = await resolveUser(token);
  } catch {
    req.user = undefined;
  }
  next();
}

export default protect;
